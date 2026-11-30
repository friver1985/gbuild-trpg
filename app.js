/* Main SPA controller: Apple-HIG Rulebook, Cross-Referenced Encyclopedia, MS Hangar Workshop & Udonarium Exporter. */
(function () {
  'use strict';

  const state = {
    data: null,
    activeTab: 'rules',
    activeDoc: 'rules',
    activeEnc: 'kits',
    encQuery: '',
    encEra: '',
    encWork: '',
    encHpRank: '',
    encArmorRank: '',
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
    sheetStack: [],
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

  function formatSigned(n) {
    return n >= 0 ? '+' + n : String(n);
  }

  async function init() {
    try {
      const resp = await fetch('./data/site_data.json', { cache: 'no-cache' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      state.data = await resp.json();
    } catch (err) {
      $('#meta-summary').textContent = 'データ読み込み失敗: ' + err.message;
      return;
    }

    const m = state.data.meta;
    $('#meta-summary').textContent =
      '全' + m.works_count + '作品・' + m.kits_count + 'キット・' + m.equipment_count +
      '装備・' + m.skills_count + 'スキル・切り札' + m.spirits_count + '種（更新: ' + m.generated_at + '）';

    setupNavigation();
    setupDetailSheet();
    setupRulebook();
    setupEncyclopedia();
    setupWorkshop();
    setupUdonarium();
  }

  /* ==================== NAVIGATION ==================== */
  function switchTab(tabName) {
    state.activeTab = tabName;
    $$('.seg-tab').forEach((btn) => {
      const on = btn.dataset.tab === tabName;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + tabName));
    if (tabName === 'udonarium') refreshUdonarium();
  }

  function setupNavigation() {
    $$('.seg-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
  }

  /* ==================== APPLE HIG DETAIL SHEET (CROSS-REFERENCE) ==================== */
  function setupDetailSheet() {
    const backdrop = $('#detail-sheet-backdrop');
    $('#sheet-close').addEventListener('click', closeSheet);
    $('#sheet-back').addEventListener('click', () => {
      if (state.sheetStack.length > 1) {
        state.sheetStack.pop();
        renderSheetTop();
      }
    });
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeSheet();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && backdrop.open) { e.preventDefault(); closeSheet(); }
    });
    backdrop.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(); });
    $('#sheet-body').addEventListener('click', (e) => {
      const eqBtn = e.target.closest('[data-inspect-equip]');
      if (eqBtn) { openEquipSheet(eqBtn.dataset.inspectEquip); return; }
      const kitBtn = e.target.closest('[data-inspect-kit]');
      if (kitBtn) { openKitSheet(kitBtn.dataset.inspectKit); return; }
      const openWs = e.target.closest('[data-sheet-open-kit]');
      if (openWs) {
        const kid = openWs.dataset.sheetOpenKit;
        closeSheet();
        openKitInWorkshop(kid);
      }
    });
  }

  function closeSheet() {
    state.sheetStack = [];
    $('#detail-sheet-backdrop').close();
  }

  function pushSheet(entry) {
    state.sheetStack.push(entry);
    if (!$('#detail-sheet-backdrop').open) $('#detail-sheet-backdrop').showModal();
    renderSheetTop();
  }

  function openKitSheet(kitId) {
    if (!state.data.kits[kitId]) return;
    pushSheet({ kind: 'kit', id: kitId });
  }

  function openEquipSheet(equipId) {
    if (!state.data.equipment[equipId]) return;
    pushSheet({ kind: 'equip', id: equipId });
  }

  function formatSkillReqBadges(s) {
    const statJa = {
      reaction: '反応', skill: '技量', tactics: '戦術',
      work: '工作', paint: '塗装', idea: '発想',
      evade: '回避', melee: '格闘', shoot: '射撃',
      armor: '装甲', guard: '盾防御', command: '指揮', rescue: '救援',
      capacity: '機能容量', custom: 'カスタム点',
    };
    const out = [];
    if (s.requires && typeof s.requires === 'object') {
      for (const [k, v] of Object.entries(s.requires)) {
        out.push('<span class="badge badge-indigo">条件: ' + esc(statJa[k] || k) + v + '以上</span>');
      }
    }
    if (s.requires_skill) {
      const ref = (state.data.fighter_skills || {})[s.requires_skill] || (state.data.builder_skills || {})[s.requires_skill];
      out.push('<span class="badge badge-indigo">前提: 《' + esc(ref ? ref.name : s.requires_skill) + '》</span>');
    }
    return out.join('');
  }

  function renderSpecText(text) {
    const lines = String(text || '').split('\n');
    if (lines.length === 1) return esc(lines[0]);
    return lines.map((ln) => {
      if (ln.startsWith('・')) {
        return '<div class="spec-bullet">' + esc(ln) + '</div>';
      }
      return '<div>' + esc(ln) + '</div>';
    }).join('');
  }

  function renderFeatureSpecHtml(e) {
    if (Array.isArray(e.spec) && e.spec.length) {
      const clsMap = {
        '常時': 'blue', '起動': 'red', '切替': 'amber', '反応': 'indigo',
        'タイミング': 'indigo', '効果': 'green', '条件': 'slate',
        '消費': 'amber', '代償': 'red', '制限': 'slate',
      };
      return '<dl class="feat-spec">' + e.spec.map((row) =>
        '<div class="feat-spec-row"><dt class="feat-tag feat-tag-' + (clsMap[row.label] || 'slate') + '">' + esc(row.label) + '</dt><dd>' + renderSpecText(row.text) + '</dd></div>'
      ).join('') + '</dl>';
    }
    return e.effect ? '<div class="enc-card-sub mt-sm">' + esc(e.effect) + '</div>' : '';
  }

  function equipBadgesHtml(e) {
    const kindJa = { shooting: '射撃', melee: '格闘', shield: '盾', feature: '機能' };
    const badges = ['<span class="badge">' + (kindJa[e.kind] || e.kind) + '</span>'];
    if (e.attribute) {
      badges.push('<span class="badge ' + (e.attribute === 'beam' ? 'badge-blue' : 'badge-amber') + '">' +
        (e.attribute === 'beam' ? 'ビーム' : '物理') + '</span>');
    }
    if ((e.hands || 0) > 0) {
      badges.push('<span class="badge badge-amber badge-mono">武器枠' + e.hands + (e.hands >= 2 ? ' (盾半減)' : '') + '</span>');
    } else {
      badges.push('<span class="badge badge-mono">機能容量' + e.capacity + '</span>');
    }
    if (e.dice) {
      badges.push('<span class="badge badge-red badge-mono">🎲 ' + esc(e.dice.formula) + '（期待' + e.damage + '）</span>');
      badges.push('<span class="badge">' + esc(e.dice.category) + '</span>');
    }
    const tags = e.tags || [];
    if (tags.includes('rack')) badges.push('<span class="badge badge-green">ラック付き（予備+1）</span>');
    if (tags.includes('spread')) badges.push('<span class="badge badge-red">散弾：相手装甲2倍</span>');
    if (tags.includes('remote') || tags.includes('psycommu') || tags.includes('gn_bit')) badges.push('<span class="badge badge-blue">オールレンジ：要《空間認識》</span>');
    if (tags.includes('rapid')) badges.push('<span class="badge badge-green">連射可</span>');
    if (tags.includes('one_shot')) badges.push('<span class="badge badge-red">1試合1回</span>');
    if (tags.includes('snare')) badges.push('<span class="badge badge-amber">拘束：移動AP+2</span>');
    if (e.ability_slot) {
      const sl = state.data.constants.ability_slots[e.ability_slot];
      if (sl) badges.push('<span class="badge badge-indigo">タグ：' + esc(sl.name) + '</span>');
    }
    return badges.join('');
  }

  function renderSheetTop() {
    const top = state.sheetStack[state.sheetStack.length - 1];
    if (!top) return;
    $('#sheet-back').classList.toggle('hidden', state.sheetStack.length <= 1);
    const eqMap = state.data.equipment;
    const slots = state.data.constants.slots;
    const slotNames = state.data.constants.slot_names;

    if (top.kind === 'kit') {
      const k = state.data.kits[top.id];
      const t = k.totals;
      $('#sheet-title').textContent = k.name;
      $('#sheet-subtitle').textContent = (k.era_name ? '[' + k.era_name + '] ' : '') + k.work + ' ／ ' + k.price.toLocaleString() + '円 ／ 耐久' + (k.hp_rank || 'C') + '・装甲' + (k.armor_rank || 'C');

      // Collect all referenced equipment (bundled items + fixed part functions) with full specs!
      const refEntries = [];
      const itemCounts = {};
      for (const it of k.items) itemCounts[it] = (itemCounts[it] || 0) + 1;
      for (const [it, cnt] of Object.entries(itemCounts)) {
        if (eqMap[it]) refEntries.push({ id: it, eq: eqMap[it], where: cnt > 1 ? '付属 ×' + cnt : '付属' });
      }
      for (const sl of slots) {
        for (const fn of k.parts[sl].functions) {
          if (eqMap[fn]) refEntries.push({ id: fn, eq: eqMap[fn], where: slotNames[sl] + '固定' });
        }
      }

      const partRows = slots.map((sl) => {
        const p = k.parts[sl];
        const fnChips = p.functions.map((f) => {
          const eq = eqMap[f];
          return '<button type="button" class="ref-chip" data-inspect-equip="' + esc(f) + '">' + esc(eq ? eq.name : f) + '</button>';
        }).join(' ') || '—';
        return '<tr><td><strong>' + esc(slotNames[sl]) + '</strong></td>' +
          '<td class="badge-mono">' + p.hp + '</td>' +
          '<td class="badge-mono">' + p.capacity + '</td>' +
          '<td class="badge-mono">' + (sl === 'body' ? '物' + p.physical + ' / ビ' + p.beam : sl === 'backpack' ? 'AP ' + p.ap : '—') + '</td>' +
          '<td>' + fnChips + '</td></tr>';
      }).join('');

      const equipRows = refEntries.map(({ id, eq, where }) => {
        let spec = '';
        if (eq.kind === 'shooting' || eq.kind === 'melee') {
          const diceTxt = eq.dice ? '<strong>' + esc(eq.dice.formula) + '</strong> (期待' + eq.damage + ')' : eq.damage;
          const attrTxt = eq.attribute === 'beam' ? 'ビーム' : '物理';
          const spTag = (eq.tags || []).includes('spread') ? ' <span class="badge badge-red">散弾2倍</span>' : '';
          spec = diceTxt + ' / 命中' + formatSigned(eq.accuracy || 0) + ' / 射程' + eq.minimum + '-' + eq.maximum + ' / ' + eq.ap + 'AP / ' + attrTxt + spTag;
        } else if (eq.kind === 'shield') {
          spec = '盾軽減 <strong>' + eq.power + '</strong> / 盾耐久 <strong>' + eq.durability + '</strong>' + ((eq.tags || []).includes('rack') ? ' / <span class="badge badge-green">ラック予備+1</span>' : '');
        } else {
          spec = esc(eq.effect || '特殊機能');
        }
        const costTxt = (eq.hands || 0) > 0 ? ('武器枠' + eq.hands) : ('機能容' + eq.capacity);
        return '<tr class="clickable-row" data-inspect-equip="' + esc(id) + '">' +
          '<td><span class="badge">' + esc(where) + '</span></td>' +
          '<td><strong>' + esc(eq.name) + '</strong></td>' +
          '<td class="badge-mono">' + costTxt + '</td>' +
          '<td>' + spec + '</td></tr>';
      }).join('');

      $('#sheet-body').innerHTML =
        '<div class="sheet-section">' +
          '<div class="form-row" style="justify-content:space-between;">' +
            '<div class="stat-pills" style="margin:0;">' +
              '<span class="badge badge-mono">合計HP ' + t.hp + '</span>' +
              '<span class="badge badge-mono">基本AP ' + t.ap + '</span>' +
              '<span class="badge badge-mono">装甲 物' + t.physical + ' / ビ' + t.beam + '</span>' +
              '<span class="badge badge-mono">合計容量 ' + t.capacity + '</span>' +
            '</div>' +
            (state.catalogPick || document.querySelector('.workshop-dialog[open]') ? '' : '<button class="btn btn-primary btn-sm" type="button" data-sheet-open-kit="' + esc(k.id) + '">🔧 このキットで製作机を開く</button>') +
          '</div>' +
        '</div>' +
        '<div class="sheet-section">' +
          '<h3>搭載武装・固定機能スペック（行クリックで詳細＆収録キット逆引き）</h3>' +
          (refEntries.length
            ? '<div class="sheet-table-wrap"><table class="sheet-table sheet-kit-equipment"><colgroup><col class="equipment-kind-col"><col class="equipment-name-col"><col class="equipment-cost-col"><col></colgroup><thead><tr><th>区分</th><th>名称</th><th>枠／容量</th><th>性能・ダメージダイス・効果</th></tr></thead><tbody>' + equipRows + '</tbody></table></div>'
            : '<p class="muted">付属武装・固定機能なし</p>') +
        '</div>' +
        '<div class="sheet-section">' +
          '<h3>6部位パーツ内訳</h3>' +
          '<table class="sheet-table"><thead><tr><th>部位</th><th>HP</th><th>容量</th><th>固有値</th><th>固定機能</th></tr></thead><tbody>' + partRows + '</tbody></table>' +
        '</div>';
    } else if (top.kind === 'equip') {
      const eq = eqMap[top.id];
      const sources = (state.data.equipment_sources || {})[top.id] || [];
      const kindJa = { shooting: '射撃武器', melee: '格闘武器', shield: '盾', feature: '特殊機能' };
      const subParts = [kindJa[eq.kind] || eq.kind];
      if (eq.attribute) subParts.push(eq.attribute === 'beam' ? 'ビーム属性' : '物理属性');
      if (eq.ability_slot && state.data.constants.ability_slots[eq.ability_slot]) {
        subParts.push('機能タグ：' + state.data.constants.ability_slots[eq.ability_slot].name);
      }
      $('#sheet-title').textContent = eq.name;
      $('#sheet-subtitle').textContent = subParts.join(' ／ ');

      let specGrid = '';
      const slotCost = (eq.hands || 0) > 0
        ? ('武器枠' + eq.hands + (eq.hands >= 2 ? ' (盾半減)' : ''))
        : ('機能容量' + eq.capacity);
      if (eq.kind === 'shooting' || eq.kind === 'melee') {
        specGrid = '<table class="sheet-table"><thead><tr><th>ダメージダイス</th><th>期待値</th><th>分類</th><th>命中補正</th><th>射程</th><th>消費AP</th><th>装備枠</th></tr></thead>' +
          '<tbody><tr>' +
            '<td class="badge-mono"><strong>' + esc(eq.dice ? eq.dice.formula : eq.damage) + '</strong></td>' +
            '<td class="badge-mono">' + eq.damage + '</td>' +
            '<td>' + esc(eq.dice ? eq.dice.category : '—') + '</td>' +
            '<td class="badge-mono">' + formatSigned(eq.accuracy || 0) + '</td>' +
            '<td class="badge-mono">' + eq.minimum + '〜' + eq.maximum + '</td>' +
            '<td class="badge-mono">' + eq.ap + 'AP</td>' +
            '<td class="badge-mono">' + esc(slotCost) + '</td>' +
          '</tr></tbody></table>';
      } else if (eq.kind === 'shield') {
        specGrid = '<table class="sheet-table"><thead><tr><th>盾軽減</th><th>盾耐久</th><th>装備枠</th></tr></thead>' +
          '<tbody><tr><td class="badge-mono"><strong>' + eq.power + '</strong></td><td class="badge-mono"><strong>' + eq.durability + '</strong></td><td class="badge-mono">' + esc(slotCost) + '</td></tr></tbody></table>';
        if (top.id === 'gatling_shield' && eqMap.gatling_shield_gun) {
          const gun = eqMap.gatling_shield_gun;
          specGrid += '<div class="mt-sm"><strong>連動機関砲：' + esc(gun.name) + '（武器枠0で自動搭載）</strong></div>' +
            '<table class="sheet-table mt-sm"><thead><tr><th>ダメージダイス</th><th>期待値</th><th>命中補正</th><th>射程</th><th>消費AP</th><th>特性</th></tr></thead>' +
            '<tbody><tr>' +
              '<td class="badge-mono"><strong>' + esc(gun.dice ? gun.dice.formula : gun.damage) + '</strong></td>' +
              '<td class="badge-mono">' + gun.damage + '</td>' +
              '<td class="badge-mono">' + formatSigned(gun.accuracy || 0) + '</td>' +
              '<td class="badge-mono">' + gun.minimum + '〜' + gun.maximum + '</td>' +
              '<td class="badge-mono">' + gun.ap + 'AP</td>' +
              '<td>物理・連射可</td>' +
            '</tr></tbody></table>';
        }
      }

      const sourceChips = sources.map((s) =>
        '<button type="button" class="ref-chip" data-inspect-kit="' + esc(s.kit_id) + '">' +
          esc(s.kit_name) + ' <span class="chip-tag">(' + esc(s.where) + ')</span></button>'
      ).join('') || '<span class="muted">キット直接収録なし（スキル・パック専用等）</span>';

      $('#sheet-body').innerHTML =
        '<div class="sheet-section"><div class="stat-pills">' + equipBadgesHtml(eq) + '</div></div>' +
        (specGrid ? '<div class="sheet-section"><h3>数値スペック</h3>' + specGrid + '</div>' : '') +
        (eq.spec || eq.effect ? '<div class="sheet-section"><h3>効果・ルール</h3>' + renderFeatureSpecHtml(eq) + '</div>' : '') +
        ((eq.tags || []).includes('spread') ? '<div class="sheet-section"><p class="status-banner err" style="margin:0;">散弾・拡散特性：威力が高い代わりに、防御側の対応装甲（PS装甲・ビーム防御補正を含む）を2倍で適用します（盾は1倍、出目12クリティカルは装甲無視）。</p></div>' : '') +
        '<div class="sheet-section"><h3>この装備が付属・内蔵されているキット（' + sources.length + '件・クリックでキット詳細）</h3><div class="ref-chips">' + sourceChips + '</div></div>';
    }
  }

  /* ==================== TAB 1: RULEBOOK ==================== */
  function setupRulebook() {
    const tabsEl = $('#doc-tabs');
    tabsEl.innerHTML = state.data.docs
      .map((d) => '<button class="sub-pill' + (d.id === state.activeDoc ? ' active' : '') + '" data-doc="' + d.id + '">' + esc(d.title) + '</button>')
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
      const parts = link.dataset.nav.split(':');
      if (parts[0] === 'doc') {
        switchTab('rules');
        renderDoc(parts[1]);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (parts[0] === 'tab') {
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
    $$('#doc-tabs .sub-pill').forEach((p) => p.classList.toggle('active', p.dataset.doc === doc.id));

    $('#doc-toc').innerHTML = doc.toc
      .map((item) => '<li class="level-' + item.level + '"><a href="#' + esc(item.id) + '">' + esc(item.text) + '</a></li>')
      .join('');

    const contentEl = $('#doc-content');
    const q = ($('#doc-search').value || '').trim();
    contentEl.innerHTML = doc.html;
    if (!q) {
      $('#doc-search-count').textContent = '';
    } else {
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
      if (node.parentNode && ['SCRIPT', 'STYLE', 'MARK', 'SVG', 'TEXT', 'TSPAN'].includes(node.parentNode.tagName.toUpperCase())) continue;
      if (node.parentNode && node.parentNode.closest('svg')) continue;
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

  /* ==================== TAB 2: CROSS-REFERENCED ENCYCLOPEDIA ==================== */
  function selectEncTab(enc) {
    state.activeEnc = enc;
    $$('#enc-tabs .sub-pill').forEach((p) => p.classList.toggle('active', p.dataset.enc === enc));
    renderEncFilters();
    renderEncResults();
  }

  function setupEncyclopedia() {
    $('#enc-availability').addEventListener('change', renderEncResults);
    $('#enc-max-price').addEventListener('change', renderEncResults);
    $('#enc-clear-filters').addEventListener('click', clearCatalogFilters);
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
      const pick = e.target.closest('[data-catalog-item]');
      if (pick) { chooseCatalogItem(pick.dataset.catalogItem, pick.dataset.catalogSide, Number(pick.dataset.catalogDelta || 0), Number(pick.dataset.catalogUpgrades ?? -1)); return; }
      const openWs = e.target.closest('[data-open-kit]');
      if (openWs) { e.stopPropagation(); openKitInWorkshop(openWs.dataset.openKit); return; }
      const eqBtn = e.target.closest('[data-inspect-equip]');
      if (eqBtn) { e.stopPropagation(); openEquipSheet(eqBtn.dataset.inspectEquip); return; }
      const kitBtn = e.target.closest('[data-inspect-kit]');
      if (kitBtn) { e.stopPropagation(); openKitSheet(kitBtn.dataset.inspectKit); return; }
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
      const ranks = ['A', 'B', 'C', 'D', 'E', 'F'];
      const hpOpts = ['<option value="">耐久ランク：すべて</option>']
        .concat(ranks.map((r) => '<option value="' + r + '"' + (state.encHpRank === r ? ' selected' : '') + '>耐久 ' + r + '</option>'))
        .join('');
      const armorOpts = ['<option value="">装甲ランク：すべて</option>']
        .concat(ranks.map((r) => '<option value="' + r + '"' + (state.encArmorRank === r ? ' selected' : '') + '>装甲 ' + r + '</option>'))
        .join('');
      const eraOpts = '<option value="">すべての区分</option>' +
        '<option value="uc"' + (state.encEra === 'uc' ? ' selected' : '') + '>宇宙世紀</option>' +
        '<option value="another"' + (state.encEra === 'another' ? ' selected' : '') + '>アナザー</option>' +
        '<option value="build"' + (state.encEra === 'build' ? ' selected' : '') + '>ビルド</option>';
      el.innerHTML =
        '<select id="f-era">' + eraOpts + '</select>' +
        '<select id="f-work">' + workOpts + '</select>' +
        '<select id="f-hp-rank">' + hpOpts + '</select>' +
        '<select id="f-armor-rank">' + armorOpts + '</select>';
      $('#f-era').addEventListener('change', (e) => { state.encEra = e.target.value; renderEncResults(); });
      $('#f-work').addEventListener('change', (e) => { state.encWork = e.target.value; renderEncResults(); });
      $('#f-hp-rank').addEventListener('change', (e) => { state.encHpRank = e.target.value; renderEncResults(); });
      $('#f-armor-rank').addEventListener('change', (e) => { state.encArmorRank = e.target.value; renderEncResults(); });
    } else if (state.activeEnc === 'equipment') {
      const cats = state.data.constants.dice_categories
        .map((c) => '<option value="' + esc(c.name) + '"' + (state.encDiceCat === c.name ? ' selected' : '') + '>' + esc(c.name) + ' (' + c.count + 'd' + c.sides + ')</option>')
        .join('');
      el.innerHTML =
        '<select id="f-kind"><option value="">すべての種別</option><option value="shooting">射撃武器</option><option value="melee">格闘武器</option><option value="shield">盾</option><option value="feature">機能・システム</option></select>' +
        '<select id="f-attr"><option value="">すべての属性</option><option value="beam">ビーム</option><option value="physical">物理</option></select>' +
        '<select id="f-dice"><option value="">すべてのダイス分類</option>' + cats + '</select>';
      $('#f-kind').value = state.encKind;
      $('#f-attr').value = state.encAttr;
      $('#f-kind').addEventListener('change', (e) => { state.encKind = e.target.value; renderEncResults(); });
      $('#f-attr').addEventListener('change', (e) => { state.encAttr = e.target.value; renderEncResults(); });
      $('#f-dice').addEventListener('change', (e) => { state.encDiceCat = e.target.value; renderEncResults(); });
    } else if (state.activeEnc === 'skills') {
      el.innerHTML =
        '<select id="f-side"><option value="">すべて</option><option value="F">ファイター</option><option value="B">ビルダー</option></select>' +
        '<select id="f-lv"><option value="">すべてのLv</option><option value="3">Lv3</option><option value="6">Lv6</option><option value="9">Lv9</option></select>';
      $('#f-side').value = state.encSkillSide;
      $('#f-lv').value = state.encSkillLv;
      $('#f-side').addEventListener('change', (e) => { state.encSkillSide = e.target.value; renderEncResults(); });
      $('#f-lv').addEventListener('change', (e) => { state.encSkillLv = e.target.value; renderEncResults(); });
    } else {
      el.innerHTML = '';
    }
  }

  function renderEquipRefChip(eqId, prefixTag) {
    const eq = state.data.equipment[eqId];
    if (!eq) return '';
    const extra = eq.dice
      ? '<span class="chip-dice">' + esc(eq.dice.formula) + '</span>'
      : eq.kind === 'shield'
        ? '<span class="chip-tag">盾' + eq.power + '/耐' + eq.durability + '</span>'
        : eq.ability_slot
          ? '<span class="chip-tag">' + esc(state.data.constants.ability_slots[eq.ability_slot].name) + '</span>'
          : '';
    const pre = prefixTag ? '<span class="chip-tag">' + esc(prefixTag) + '</span>' : '';
    return '<button type="button" class="ref-chip" data-inspect-equip="' + esc(eqId) + '">' + pre + esc(eq.name) + extra + '</button>';
  }

  function renderEncResults() {
    const q = state.encQuery;
    const out = $('#enc-results');
    const eqMap = state.data.equipment;
    const slots = state.data.constants.slots;
    const slotNames = state.data.constants.slot_names;

    if (state.activeEnc === 'kits') {
      const kits = Object.values(state.data.kits).filter((k) => {
        if (!catalogMatchesSelection('kits', k.id)) return false;
        if (state.encEra && k.era !== state.encEra) return false;
        if (state.encWork && k.work !== state.encWork) return false;
        if (state.encHpRank && k.hp_rank !== state.encHpRank) return false;
        if (state.encArmorRank && k.armor_rank !== state.encArmorRank) return false;
        if (!q) return true;
        const hay = [k.id, k.name, k.work, k.era_name || '', '耐久' + k.hp_rank, '装甲' + k.armor_rank, ...k.items.map((i) => eqMap[i] ? eqMap[i].name : i),
          ...slots.flatMap((s) => k.parts[s].functions.map((f) => eqMap[f] ? eqMap[f].name : f))].join(' ').toLowerCase();
        return catalogSearch(q, hay);
      });
      $('#enc-count').textContent = kits.length + ' / ' + state.data.meta.kits_count + ' キット表示中';
      out.innerHTML = kits.map((k) => {
        const t = k.totals;
        const uniqueItems = Array.from(new Set(k.items));
        const itemChips = uniqueItems.map((it) => renderEquipRefChip(it)).join('');
        const fixedChips = slots.flatMap((s) =>
          k.parts[s].functions.map((f) => renderEquipRefChip(f, slotNames[s].slice(0, 1) + ':'))
        ).join('');
        const eraCls = k.era === 'uc' ? 'badge-blue' : k.era === 'build' ? 'badge-amber' : 'badge-indigo';
        return '<div class="card card-interactive" data-inspect-kit="' + esc(k.id) + '">' +
          '<div class="enc-card-top"><div><div class="enc-card-title">' + esc(k.name) + '</div><div class="enc-card-sub">' + (k.era_name ? '<span class="badge ' + eraCls + '">' + esc(k.era_name) + '</span> ' : '') + esc(k.work) + '</div></div>' +
          '<div class="price-tag">' + k.price.toLocaleString() + '円</div></div>' +
          '<div class="stat-pills">' +
            '<span class="badge badge-blue badge-mono">耐久' + esc(k.hp_rank || 'C') + ' (' + t.hp + ')</span>' +
            '<span class="badge badge-indigo badge-mono">装甲' + esc(k.armor_rank || 'C') + ' (物' + t.physical + '/ビ' + t.beam + ')</span>' +
            '<span class="badge badge-mono">AP ' + t.ap + '</span>' +
            ((k.parts.backpack.functions || []).includes('weapon_container') ? '<span class="badge badge-green">予備枠+2</span>' : (k.parts.backpack.functions || []).includes('weapon_rack') ? '<span class="badge badge-green">予備枠+1</span>' : '') +
            ((k.parts.backpack.functions || []).includes('subarm_mount') ? '<span class="badge badge-amber">武器枠+1/盾2</span>' : '') +
          '</div>' +
          (itemChips ? '<div class="enc-card-sub">付属武装・装備</div><div class="ref-chips">' + itemChips + '</div>' : '') +
          (fixedChips ? '<div class="enc-card-sub mt-sm">固定機能・武装</div><div class="ref-chips">' + fixedChips + '</div>' : '') +
          '<div class="card-actions">' +
            '<button type="button" class="btn btn-secondary btn-sm" data-inspect-kit="' + esc(k.id) + '">詳細・全武装表</button>' +
            (state.catalogPick ? catalogChoiceButton('kits', k.id) : '<button type="button" class="btn btn-primary btn-sm" data-open-kit="' + esc(k.id) + '">製作机で開く</button>') +
          '</div>' +
        '</div>';
      }).join('');
    } else if (state.activeEnc === 'equipment') {
      const items = Object.entries(eqMap).filter(([k, e]) => {
        if (!catalogMatchesSelection('equipment', k)) return false;
        if (state.encKind && e.kind !== state.encKind) return false;
        if (state.encAttr && e.attribute !== state.encAttr) return false;
        if (state.encDiceCat && (!e.dice || e.dice.category !== state.encDiceCat)) return false;
        if (!q) return true;
        const hay = [k, e.name, e.kind, e.attribute || '', e.effect || '', (e.tags || []).join(' '), e.dice ? e.dice.category + ' ' + e.dice.formula : ''].join(' ').toLowerCase();
        return catalogSearch(q, hay);
      });
      $('#enc-count').textContent = items.length + ' / ' + state.data.meta.equipment_count + ' 装備表示中';
      out.innerHTML = items.map(([eqId, e]) => {
        const sources = (state.data.equipment_sources || {})[eqId] || [];
        const srcPreview = sources.slice(0, 4).map((s) =>
          '<button type="button" class="ref-chip" data-inspect-kit="' + esc(s.kit_id) + '">' + esc(s.kit_name) + '</button>'
        ).join('') + (sources.length > 4 ? '<span class="badge">他 ' + (sources.length - 4) + '機</span>' : '');
        let body = '';
        if (e.kind === 'shooting' || e.kind === 'melee') {
          body = '<div class="enc-card-sub">命中 ' + formatSigned(e.accuracy || 0) + ' ／ 射程 ' + e.minimum + '〜' + e.maximum + ' ／ 消費 ' + e.ap + 'AP</div>';
        } else if (e.kind === 'shield') {
          body = '<div class="enc-card-sub">盾軽減 ' + e.power + ' ／ 盾耐久 ' + e.durability + '</div>';
        }
        if (e.spec || e.effect) body += renderFeatureSpecHtml(e);
        return '<div class="card card-interactive" data-inspect-equip="' + esc(eqId) + '">' +
          '<div class="enc-card-title">' + esc(e.name) + '</div>' +
          '<div class="stat-pills">' + equipBadgesHtml(e) + '</div>' +
          body +
          (sources.length ? '<div class="enc-card-sub mt-sm">収録キット（' + sources.length + '）</div><div class="ref-chips">' + srcPreview + '</div>' : '') + catalogChoiceButton('equipment', eqId) +
        '</div>';
      }).join('');
    } else if (state.activeEnc === 'skills') {
      const allSkills = [
        ...Object.entries(state.data.fighter_skills).map(([id, s]) => Object.assign({ id, side: 'F' }, s)),
        ...Object.entries(state.data.builder_skills).map(([id, s]) => Object.assign({ id, side: 'B' }, s)),
      ].filter((s) => {
        if (!catalogMatchesSelection('skills', s.id, s.side)) return false;
        if (state.encSkillSide && s.side !== state.encSkillSide) return false;
        if (state.encSkillLv && String(s.level) !== state.encSkillLv) return false;
        if (!q) return true;
        return catalogSearch(q, s.id, s.name, s.type, s.effect, s.limit, formatSkillReqBadges(s));
      });
      $('#enc-count').textContent = allSkills.length + ' / ' + state.data.meta.skills_count + ' スキル表示中';
      out.innerHTML = allSkills.map((s) =>
        '<div class="card">' +
          '<div class="enc-card-top"><div class="enc-card-title">《' + esc(s.name) + '》</div>' +
          '<span class="badge ' + (s.side === 'F' ? 'badge-blue' : 'badge-green') + '">' + (s.side === 'F' ? 'ファイター' : 'ビルダー') + ' Lv' + s.level + '</span></div>' +
          '<div class="stat-pills">' +
            (s.type ? '<span class="badge">' + esc(s.type) + '</span>' : '') +
            formatSkillReqBadges(s) +
          '</div>' +
          renderFeatureSpecHtml(s) + catalogChoiceButton('skills', s.id, s.side) +
        '</div>'
      ).join('');
    } else if (state.activeEnc === 'packs') {
      const packs = Object.entries(state.data.constants.packs).filter(([id, pack]) => catalogMatchesSelection('packs', id) && catalogSearch(q, pack.name, ...pack.items.map((item) => eqMap[item]?.name || item)));
      $('#enc-count').textContent = packs.length + ' パック表示中';
      out.innerHTML = packs.map(([id, pack]) => '<div class="card"><div class="enc-card-title">' + esc(pack.name) + '</div><div class="price-tag">' + pack.price.toLocaleString() + '円</div><div class="ref-chips">' + pack.items.map((item) => renderEquipRefChip(item)).join('') + '</div>' + catalogChoiceButton('packs', id) + '</div>').join('');
    } else {
      const spCards = Object.entries(state.data.constants.spirit_commands).map(([, sp]) =>
        '<div class="card">' +
          '<div class="enc-card-top"><div class="enc-card-title">〔' + esc(sp.name) + '〕</div><span class="badge badge-red">切り札 / AP 0</span></div>' +
          renderFeatureSpecHtml(sp) +
        '</div>'
      );
      const toolCards = Object.entries(state.data.constants.tools).filter(([id, t]) => catalogMatchesSelection('spirits', id) && catalogSearch(q, t.name, JSON.stringify(t))).map(([id, t]) => {
        const eff = ['hp', 'capacity', 'beam', 'custom'].filter((k) => t[k]).map((k) => ({ hp: '耐久', capacity: '容量', beam: 'ビーム装甲', custom: 'カスタム枠' }[k] + '+' + t[k])).join(' / ');
        return '<div class="card">' +
          '<div class="enc-card-top"><div class="enc-card-title">' + esc(t.name) + '</div><div class="price-tag">' + t.price.toLocaleString() + '円</div></div>' +
          '<div class="stat-pills"><span class="badge badge-green">恒久ツール</span><span class="badge">' + esc(eff) + '</span></div>' +
          '<div class="enc-card-sub">《常連》取得時は ' + Math.max(100, t.price - 2000).toLocaleString() + '円（2,000円引き）。購入IAP 0。</div>' + catalogChoiceButton('spirits', id) +
        '</div>';
      });
      $('#enc-count').textContent = state.catalogPick ? toolCards.length + ' ツール表示中' : '切り札 ' + spCards.length + '種・恒久ツール ' + toolCards.length + '種';
      out.innerHTML = (state.catalogPick ? [] : spCards.filter((html) => catalogSearch(q, html))).concat(toolCards).join('');
    }
    if (!out.innerHTML) out.innerHTML = '<p class="muted">該当する候補がありません。「絞込解除」で条件を戻せます。</p>';
  }

  /* ==================== TAB 3: BROWSER WORKSHOP ==================== */
  function catalogSearch(query, ...values) {
    const norm = (value) => String(value || '').normalize('NFKC').toLowerCase();
    const text = norm(values.join(' '));
    return norm(query).trim().split(/\s+/).every((word) => text.includes(word));
  }

  function clearCatalogFilters() {
    ['encQuery', 'encEra', 'encWork', 'encHpRank', 'encArmorRank', 'encKind', 'encAttr', 'encDiceCat', 'encSkillSide', 'encSkillLv'].forEach((key) => { state[key] = ''; });
    $('#enc-search').value = '';
    $('#enc-availability').value = '';
    $('#enc-max-price').value = '';
    renderEncFilters();
    renderEncResults();
  }

  function catalogSelected(kind, id, side) {
    const row = state.wsRow;
    if (!row) return false;
    if (kind === 'kits') return state.catalogPick?.slot ? row.build.parts[state.catalogPick.slot] === id : row.build.owned_kits.includes(id);
    if (kind === 'equipment') return row.build.active.includes(id);
    if (kind === 'skills') return row.pilot[side === 'F' ? 'fighter_skills' : 'builder_skills'].includes(id);
    if (kind === 'spirits') return row.pilot.tools.includes(id);
    return false;
  }

  function catalogAvailable(kind, id, side) {
    const row = state.wsRow;
    if (!row) return true;
    if (kind === 'equipment') return !!computeAvailableInventory(row)[id];
    if (kind === 'kits') {
      const slot = state.catalogPick?.slot;
      return row.build.owned_kits.includes(id) || !!slot && (row.build.parts[slot] === id || [...row.build.owned_parts, ...row.build.crafted_parts].some((part) => part[0] === id && part[1] === slot) || row.build.enhanced_parts.some((part) => part.kit === id && part.slot === slot));
    }
    if (kind === 'skills') {
      if (catalogSelected(kind, id, side)) return true;
      const pilot = deepCopy(row.pilot);
      pilot[side === 'F' ? 'fighter_skills' : 'builder_skills'].push(id);
      try { GBRules.validatePilot(pilot, row.initial, state.data); return true; } catch (_) { return false; }
    }
    return true;
  }

  function catalogMatchesSelection(kind, id, side) {
    const availability = $('#enc-availability').value;
    if (availability === 'selected' && !catalogSelected(kind, id, side)) return false;
    if (availability === 'available' && !catalogAvailable(kind, id, side)) return false;
    const price = Number($('#enc-max-price').value || 0);
    const entry = kind === 'kits' ? state.data.kits[id] : kind === 'packs' ? state.data.constants.packs[id] : kind === 'spirits' ? state.data.constants.tools[id] : null;
    return !price || !entry || entry.price <= price;
  }

  function catalogChoiceButton(kind, id, side = '') {
    if (!state.catalogPick || state.catalogPick.kind !== kind) return '';
    if (kind === 'kits' && state.catalogPick.slot) {
      const slot = state.catalogPick.slot;
      const choices = ownedPartChoices(id, slot);
      if (!choices.length) return '<p class="catalog-choice muted">この部位は未所持です。所持品へ追加してから選択できます。</p>';
      const fitted = state.wsRow.build.part_upgrades[slot] || {};
      return '<div class="catalog-choice">' + choices.map(({index, upgrades}) => {
        const selected = state.wsRow.build.parts[slot] === id && Object.keys(fitted).length === Object.keys(upgrades).length && Object.keys(fitted).every((key) => fitted[key] === upgrades[key]);
        const label = index < 0 ? '通常部位' : '強化部位（' + Object.entries(upgrades).map(([key, value]) => ({hp:'耐久', capacity:'容量', physical:'物理装甲', beam:'ビーム装甲'}[key] || key) + '＋' + value).join('・') + '）';
        return '<button type="button" class="btn ' + (selected ? 'btn-secondary' : 'btn-primary') + '" data-catalog-item="' + esc(id) + '" data-catalog-upgrades="' + index + '">' + esc(label) + (selected ? '：装着中' : 'を使う') + '</button>';
      }).join('') + '</div>';
    }
    if (kind === 'equipment' && id === 'gn_drive' && computeAvailableInventory(state.wsRow)[id] > 1) {
      const count = state.wsRow.build.active.filter((item) => item === id).length;
      const max = computeAvailableInventory(state.wsRow)[id];
      return '<div class="catalog-choice">搭載 ' + count + ' / 所持 ' + max + '基 <button type="button" class="btn btn-secondary" data-catalog-item="gn_drive" data-catalog-delta="-1"' + (count ? '' : ' disabled') + '>1基外す</button><button type="button" class="btn btn-primary" data-catalog-item="gn_drive" data-catalog-delta="1"' + (count < max ? '' : ' disabled') + '>1基追加</button></div>';
    }
    const selected = catalogSelected(kind, id, side);
    const disabled = !selected && (kind === 'skills' || kind === 'equipment') && !catalogAvailable(kind, id, side);
    const label = kind === 'kits' ? (state.catalogPick.slot ? (selected ? '装着中' : 'この部位に使う') : 'キットを1箱追加') : kind === 'packs' ? 'パックを追加' : selected ? '選択を外す' : '選択する';
    return '<div class="catalog-choice"><button type="button" class="btn ' + (selected ? 'btn-secondary' : 'btn-primary') + '" data-catalog-item="' + esc(id) + '" data-catalog-side="' + side + '"' + (disabled ? ' disabled title="所持・取得条件を満たしていません"' : '') + '>' + label + '</button>' + (disabled ? '<span class="muted">所持・取得条件を満たしていません</span>' : '') + '</div>';
  }

  function ownedPartChoices(id, slot) {
    const build = state.wsRow.build;
    const choices = [];
    if (build.owned_kits.includes(id) || [...build.owned_parts, ...build.crafted_parts].some((part) => part[0] === id && part[1] === slot)) choices.push({index:-1, upgrades:{}});
    build.enhanced_parts.forEach((part, index) => { if (part.kit === id && part.slot === slot) choices.push({index, upgrades:part.upgrades}); });
    return choices;
  }

  function chooseCatalogItem(id, side, delta = 0, upgradeIndex = -1) {
    const pick = state.catalogPick;
    if (!pick) return;
    const row = state.wsRow;
    const toggle = (values) => values.includes(id) ? values.filter((value) => value !== id) : [...values, id];
    if (pick.kind === 'kits' && pick.slot) {
      const choice = ownedPartChoices(id, pick.slot).find((entry) => entry.index === upgradeIndex);
      if (!choice) return;
      row.build.parts[pick.slot] = id;
      if (Object.keys(choice.upgrades).length) row.build.part_upgrades[pick.slot] = deepCopy(choice.upgrades);
      else delete row.build.part_upgrades[pick.slot];
    } else if (pick.kind === 'kits') row.build.owned_kits.push(id);
    else if (pick.kind === 'equipment') {
      if (!catalogSelected('equipment', id) && !catalogAvailable('equipment', id)) return;
      if (id === 'gn_drive' && delta) {
        const count = row.build.active.filter((item) => item === id).length;
        const next = Math.max(0, Math.min(computeAvailableInventory(row)[id] || 0, count + delta));
        row.build.active = row.build.active.filter((item) => item !== id).concat(Array(next).fill(id));
      } else row.build.active = toggle(row.build.active);
      if (!row.build.active.includes(id)) { delete row.build.custom[id]; if (row.build.dedicated === id) row.build.dedicated = null; }
    } else if (pick.kind === 'skills') {
      if (!catalogSelected('skills', id, side) && !catalogAvailable('skills', id, side)) return;
      const key = side === 'F' ? 'fighter_skills' : 'builder_skills'; row.pilot[key] = toggle(row.pilot[key]);
    } else if (pick.kind === 'spirits') row.pilot.tools = toggle(row.pilot.tools);
    else if (pick.kind === 'packs') row.build.extra_items.push(...state.data.constants.packs[id].items);
    renderWorkshop();
    renderEncResults();
    $('#ws-catalog-status').textContent = $('#ws-status-banner').textContent;
  }

  function setupCatalogPicker() {
    let original, previous, previousAvailability, previousPrice;
    const dialog = $('#ws-catalog');
    const panel = $('#tab-encyclopedia');
    function finish(apply) {
      if (!state.catalogPick) return;
      if (!apply) { Object.keys(state.wsRow).forEach((key) => delete state.wsRow[key]); Object.assign(state.wsRow, original); }
      state.catalogPick = null;
      $('#enc-home').after(panel);
      panel.classList.remove('active');
      Object.assign(state, previous);
      $('#enc-search').value = state.encQuery;
      $('#enc-availability').value = previousAvailability;
      $('#enc-max-price').value = previousPrice;
      document.querySelectorAll('#enc-tabs [data-enc]').forEach((button) => { button.hidden = false; });
      dialog.close(); renderWorkshop(); selectEncTab(state.activeEnc);
    }
    function open(kind, slot) {
      original = deepCopy(state.wsRow);
      previous = Object.fromEntries(Object.entries(state).filter(([key]) => key.startsWith('enc') || key === 'activeEnc'));
      previousAvailability = $('#enc-availability').value; previousPrice = $('#enc-max-price').value;
      state.catalogPick = { kind, slot };
      $('#ws-catalog-title').textContent = slot ? state.data.constants.slot_names[slot] + 'の部位を所持品から選ぶ' : {kits:'キットを図鑑から追加', skills:'スキルを図鑑から選ぶ', equipment:'装備を図鑑から選ぶ', spirits:'ツールを図鑑から選ぶ', packs:'追加パックを図鑑から選ぶ'}[kind];
      $('#ws-catalog-content').append(panel); panel.classList.add('active');
      state.activeEnc = kind; clearCatalogFilters();
      if (kind === 'equipment' || slot) $('#enc-availability').value = 'available';
      document.querySelectorAll('#enc-tabs [data-enc]').forEach((button) => { button.hidden = button.dataset.enc !== kind; });
      selectEncTab(kind); $('#ws-catalog-status').textContent = $('#ws-status-banner').textContent; dialog.showModal();
    }
    document.querySelectorAll('[data-catalog-pick]').forEach((button) => button.addEventListener('click', () => open(button.dataset.catalogPick)));
    $('#ws-parts-overview').onclick = (e) => { const button = e.target.closest('[data-catalog-slot]'); if (button) open('kits', button.dataset.catalogSlot); };
    $('#ws-catalog-cancel').addEventListener('click', () => finish(false));
    $('#ws-catalog-apply').addEventListener('click', () => finish(true));
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); finish(false); });
  }

  function openKitInWorkshop(kitId) {
    state.wsParty = null;
    $('#ws-party-select').innerHTML = '<option value="0">PC1</option>';
    const kit = state.data.kits[kitId];
    if (!kit) return;
    const parts = {};
    for (const sl of state.data.constants.slots) parts[sl] = kitId;
    const isExpensive = kit.price > 3000;
    const bSkills = isExpensive ? ['parents_backlog'] : ['reinforce'];
    const hasAllRange = (kit.items || []).some((eid) => {
      const e = state.data.equipment[eid];
      const t = (e && e.tags) || [];
      return t.includes('remote') || t.includes('psycommu') || t.includes('gn_bit');
    });
    const fSkills = hasAllRange ? ['spatial_awareness'] : ['aimed_shot'];
    state.wsRow = {
      pilot: {
        name: '新規パイロット',
        fighter: [2, 2, 1],
        builder: [1, 1, 1],
        fighter_skills: fSkills,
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
    setupWorkshopDialogs();
    setupCatalogPicker();
    $('#ws-clear-pack-items').addEventListener('click', () => { state.wsRow.build.extra_items = []; renderWorkshop(); });
    const exSel = $('#ws-example-select');
    exSel.innerHTML = state.data.examples
      .map((ex, idx) => '<option value="' + idx + '">' + esc(ex.pilot.name) + ' — ' + esc(ex.build.name) + '</option>')
      .join('');

    state.wsRow = deepCopy(state.data.examples[0]);

    $('#ws-load-example').addEventListener('click', () => {
      state.wsParty = null;
      $('#ws-party-select').innerHTML = '<option value="0">PC1</option>';
      const idx = parseInt(exSel.value, 10) || 0;
      state.wsRow = deepCopy(state.data.examples[idx]);
      renderWorkshop();
    });
    $('#ws-new-blank').addEventListener('click', () => openKitInWorkshop('gundam'));
    $('#ws-growth-mode').addEventListener('change', (e) => {
      state.wsRow.initial = !e.target.checked;
      renderWorkshop();
    });
    $('#ws-pilot-name').addEventListener('input', (e) => { state.wsRow.pilot.name = e.target.value; updateWorkshopSummary(); });
    $('#ws-build-name').addEventListener('input', (e) => { state.wsRow.build.name = e.target.value; updateWorkshopSummary(); });

    $('#ws-export-json').addEventListener('click', () => {
      const rows = state.wsParty || [state.wsRow];
      try { rows.forEach((row) => GBRules.assemble(row, state.data)); }
      catch (err) { alert('保存できません: ' + err.message); return; }
      const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
      downloadBlob(blob, (state.wsRow.build.name || 'gunpla') + '.json');
    });
    $('#ws-import-json').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const rows = Array.isArray(parsed) ? parsed : [parsed];
        if (rows.length < 1 || rows.length > 5) throw new Error('1〜5人の編成を指定してください');
        rows.forEach((row) => {
          if (!row || !row.pilot || !row.build) throw new Error('pilot / build を含むJSONを指定してください');
          normalizeRow(row);
        });
        state.wsParty = rows;
        state.wsRow = rows[0];
        $('#ws-party-select').innerHTML = rows.map((row, i) => '<option value="' + i + '">PC' + (i + 1) + ' ' + esc(row.pilot.name) + '</option>').join('');
        $('#ws-party-select').value = '0';
        renderWorkshop();
      } catch (err) {
        alert('JSON読込エラー: ' + err.message);
      }
      e.target.value = '';
    });
    $('#ws-party-select').addEventListener('change', (e) => {
      if (state.wsParty) { state.wsRow = state.wsParty[Number(e.target.value)]; renderWorkshop(); }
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
    // Ownership is independent of the currently fitted upgrades. Ensure each
    // fitted enhanced part exists without discarding spare physical parts.
    const enh = row.build.enhanced_parts || [];
    for (const sl of state.data.constants.slots) {
      const mods = (row.build.part_upgrades || {})[sl];
      if (mods && Object.keys(mods).length > 0) {
        if (!enh.some((e) => e.kit === row.build.parts[sl] && e.slot === sl &&
          Object.keys(e.upgrades).length === Object.keys(mods).length &&
          Object.keys(mods).every((key) => e.upgrades[key] === mods[key]))) {
          enh.push({ kit: row.build.parts[sl], slot: sl, upgrades: deepCopy(mods) });
        }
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

  function setupWorkshopDialogs() {
    // Edit a draft in place so existing handlers and imported party references
    // remain intact; cancel restores the complete original row.
    let active = null;
    let original = null;
    function finish(apply) {
      if (!active) return;
      const dialog = active;
      if (!apply) {
        Object.keys(state.wsRow).forEach((key) => delete state.wsRow[key]);
        Object.assign(state.wsRow, original);
      }
      active = null;
      original = null;
      dialog.close();
      renderWorkshop();
    }
    document.querySelectorAll('[data-workshop-dialog]').forEach((button) => {
      button.addEventListener('click', () => {
        active = document.getElementById(button.dataset.workshopDialog);
        original = deepCopy(state.wsRow);
        active.showModal();
        updateWorkshopSummary();
      });
    });
    document.querySelectorAll('.workshop-dialog').forEach((dialog) => {
      dialog.addEventListener('cancel', (e) => { e.preventDefault(); finish(false); });
      dialog.querySelectorAll('[data-workshop-cancel]').forEach((button) => button.addEventListener('click', () => finish(false)));
      dialog.querySelector('[data-workshop-apply]').addEventListener('click', () => finish(true));
    });
  }

  function renderSheetOverview() {
    const row = state.wsRow;
    $('#ws-pilot-overview').innerHTML = '<div class="sheet-field-label">パイロット</div><strong>' + esc(row.pilot.name || '未設定') + '</strong>' +
      '<div class="sheet-field-label">機体名</div><strong>' + esc(row.build.name || '未設定') + '</strong>' +
      '<div class="sheet-attributes">' + [['ファイター', ['反応', '技量', '戦術'], row.pilot.fighter], ['ビルダー', ['工作', '塗装', '発想'], row.pilot.builder]]
        .map(([side, labels, values]) => '<div><div class="sheet-field-label">' + side + ' Lv' + values.reduce((a, b) => a + b, 0) + '</div>' + labels.map((label, i) => '<div class="sheet-attribute"><span>' + label + '</span><strong>' + values[i] + '</strong></div>').join('') + '</div>').join('') + '</div>';
    $('#ws-parts-overview').innerHTML = state.data.constants.slots.map((slot) => {
      const kit = state.data.kits[row.build.parts[slot]];
      const upgrades = Object.values(row.build.part_upgrades[slot] || {}).reduce((a, b) => a + b, 0);
      return '<div><span class="sheet-field-label">' + esc(state.data.constants.slot_names[slot]) + '</span><strong>' + esc(kit ? kit.name : row.build.parts[slot]) + (upgrades ? ' ＋' + upgrades : '') + '</strong><button type="button" class="catalog-part-button" data-catalog-slot="' + slot + '">所持品から変更</button></div>';
    }).join('');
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
    $('#ws-selected-skills').innerHTML = [['ファイター', p.fighter_skills, state.data.fighter_skills], ['ビルダー', p.builder_skills, state.data.builder_skills]]
      .map(([label, selected, catalog]) => '<div><div class="sheet-field-label">' + label + '</div>' +
        (selected.map((id) => { const sk = catalog[id]; return '<div class="sheet-skill"><strong>' + esc(sk ? sk.name : id) + '</strong>' +
          (sk ? '<span class="skill-desc">' + esc(sk.effect) + '</span>' : '') + '</div>'; }).join('') || '<span class="muted">未取得</span>') + '</div>').join('');
  }

  function renderOwnedKitsAndPacks() {
    const row = state.wsRow;
    $('#ws-owned-extras').innerHTML = '<div class="sheet-field-label">追加装備・恒久ツール</div>' +
      ([...(row.pilot.tools || []).map((id) => state.data.constants.tools[id]?.name || id),
        ...Object.entries((row.build.extra_items || []).reduce((all, id) => { all[id] = (all[id] || 0) + 1; return all; }, {})).map(([id, n]) => (state.data.equipment[id]?.name || id) + (n > 1 ? ' ×' + n : ''))]
        .map((name) => '<span class="badge">' + esc(name) + '</span>').join(' ') || '<span class="muted">なし</span>');
    $('#ws-owned-kits').innerHTML = row.build.owned_kits.map((id) => '<span class="chip">' + esc(state.data.kits[id]?.name || id) + '</span>').join('') || '<span class="muted">キットなし</span>';
    const kitsEl = $('#ws-edit-owned-kits');
    kitsEl.innerHTML = row.build.owned_kits.map((kid, idx) => {
      const k = state.data.kits[kid];
      return '<span class="chip"><span style="cursor:pointer" data-inspect-kit="' + esc(kid) + '">' + esc(k ? k.name : kid) + '（' + (k ? k.price.toLocaleString() + '円' : '') + '）</span>' +
        '<button type="button" data-rm-kit="' + idx + '" title="削除">×</button></span>';
    }).join('') || '<span class="muted">キット未追加</span>';
    kitsEl.onclick = (e) => {
      const btn = e.target.closest('[data-rm-kit]');
      if (btn) {
        row.build.owned_kits.splice(parseInt(btn.dataset.rmKit, 10), 1);
        renderWorkshop();
        return;
      }
      const insp = e.target.closest('[data-inspect-kit]');
      if (insp) openKitSheet(insp.dataset.inspectKit);
    };

  }

  function renderPartsEditor() {
    const row = state.wsRow;
    const grid = $('#ws-parts-grid');
    grid.innerHTML = state.data.constants.slots.map((sl) => {
      const curKit = row.build.parts[sl];
      const pInfo = state.data.kits[curKit] ? state.data.kits[curKit].parts[sl] : null;
      const fnChips = pInfo && pInfo.functions.length
        ? '<div class="ref-chips">' + pInfo.functions.map((f) => renderEquipRefChip(f)).join('') + '</div>'
        : '';
      let upgHtml = '';
      if (!row.initial) {
        const u = (row.build.part_upgrades || {})[sl] || {};
        upgHtml = '<div class="part-upg-row"><span>強化(+3迄):</span>' +
          '<label>HP<input type="number" min="0" max="3" data-upg="' + sl + ':hp" value="' + (u.hp || 0) + '"></label>' +
          '<label>容<input type="number" min="0" max="3" data-upg="' + sl + ':capacity" value="' + (u.capacity || 0) + '"></label>' +
          (sl === 'body'
            ? '<label>物<input type="number" min="0" max="3" data-upg="' + sl + ':physical" value="' + (u.physical || 0) + '"></label>' +
              '<label>ビ<input type="number" min="0" max="3" data-upg="' + sl + ':beam" value="' + (u.beam || 0) + '"></label>'
            : '') +
          '</div>';
      }
      const badgeTxt = pInfo
        ? 'HP ' + pInfo.hp + ' / 容 ' + pInfo.capacity + (sl === 'body' ? ' / 物' + pInfo.physical + ' ビ' + pInfo.beam : sl === 'backpack' ? ' / AP ' + pInfo.ap : '')
        : '';
      return '<div class="part-box" data-slot="' + sl + '">' +
        '<label><span>' + esc(state.data.constants.slot_names[sl]) + '</span><span class="badge badge-mono">' + esc(badgeTxt) + '</span></label>' +
        '<strong>' + esc(state.data.kits[curKit]?.name || curKit) + '</strong>' +
        fnChips +
        upgHtml +
      '</div>';
    }).join('');

    grid.onclick = (e) => {
      const eqBtn = e.target.closest('[data-inspect-equip]');
      if (eqBtn) openEquipSheet(eqBtn.dataset.inspectEquip);
    };
    grid.onchange = (e) => {
      const upg = e.target.closest('[data-upg]');
      if (upg) {
        const [sl, stat] = upg.dataset.upg.split(':');
        const old = row.build.part_upgrades[sl] || {};
        const index = row.build.enhanced_parts.findIndex((e) => e.kit === row.build.parts[sl] && e.slot === sl &&
          Object.keys(e.upgrades).length === Object.keys(old).length && Object.keys(old).every((k) => e.upgrades[k] === old[k]));
        if (index >= 0) row.build.enhanced_parts.splice(index, 1);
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
    const custEl = $('#ws-custom-list');
    const customTargets = Array.from(new Set(row.build.active)).filter((k) => {
      const eq = state.data.equipment[k];
      return eq && (eq.kind === 'shooting' || eq.kind === 'melee' || eq.kind === 'shield');
    });
    custEl.innerHTML = customTargets.map((k) => {
      const eq = state.data.equipment[k];
      const cur = row.build.custom[k] || {};
      const inputs = [];
      const isHybrid = k === 'gatling_shield';
      if (eq.kind === 'shooting' || eq.kind === 'melee' || isHybrid) {
        inputs.push('<label>威力+<input type="number" min="0" max="4" data-cust="' + esc(k) + ':damage" value="' + (cur.damage || 0) + '"></label>');
        inputs.push('<label>命中+<input type="number" min="0" max="2" data-cust="' + esc(k) + ':accuracy" value="' + (cur.accuracy || 0) + '"></label>');
      }
      if (eq.kind === 'shooting' || isHybrid) {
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
    renderSheetOverview();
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
      banner.textContent = '✓ ルール適合・出撃可能 — 武器枠 ' + st.used_hands + '/' + (st.hand_slots + st.reserve_slots) +
        '（手' + st.hand_slots + '＋予備' + st.reserve_slots + '） ／ 機能容量 ' + st.used_capacity + '/' + st.capacity +
        ' ／ カスタム ' + st.custom_spent + '/' + st.custom_budget + budgetTxt;
      $('#ws-custom-badge').textContent = 'カスタム ' + st.custom_spent + ' / ' + st.custom_budget;

      const weaponsHtml = Object.values(st.equipment)
        .filter((e) => e.kind === 'shooting' || e.kind === 'melee')
        .map((e) => {
          const isMelee = e.kind === 'melee';
          const hitMod = (isMelee ? st.melee : st.shoot) + (e.accuracy || 0);
          const ovDmg = isMelee ? (st.melee_overflow || 0) : (st.shoot_overflow || 0);
          const totalDmg = e.damage + ovDmg;
          const formulaStr = e.dice
            ? (e.dice.count + 'd' + e.dice.sides + ((totalDmg - e.dice.mean) > 0 ? '+' + (totalDmg - e.dice.mean) : (totalDmg - e.dice.mean) < 0 ? String(totalDmg - e.dice.mean) : ''))
            : String(totalDmg);
          return '<tr><th scope="row">' + esc(e.name) + ((e.tags || []).includes('spread') ? '<small>散弾：装甲2倍</small>' : '') + '</th>' +
            '<td>2d6' + formatSigned(hitMod) + '</td><td>' + esc(formulaStr) + '</td><td>' + e.minimum + '–' + e.maximum + '</td><td>' + e.ap + '</td></tr>';
        }).join('');
      const features = Object.entries(st.equipment).filter(([, e]) => e.kind === 'feature');
      $('#ws-equipped-summary').innerHTML = (weaponsHtml ? '<div class="sheet-table-wrap"><table class="sheet-weapons"><thead><tr><th>武装</th><th>命中</th><th>被害</th><th>射程</th><th>AP</th></tr></thead><tbody>' + weaponsHtml + '</tbody></table></div>' : '<p class="muted">武装未選択</p>') +
        (features.length ? '<div class="sheet-field-label">搭載機能</div><div class="stat-pills">' + features.map(([id, e]) => '<button type="button" class="badge sheet-feature" data-inspect-equip="' + esc(id) + '">' + esc(e.name) + '</button>').join('') + '</div>' : '');
      $('#ws-equipped-summary').onclick = (e) => { const button = e.target.closest('[data-inspect-equip]'); if (button) openEquipSheet(button.dataset.inspectEquip); };

      const sh = st.shield_key ? st.equipment[st.shield_key] : null;
      const ovHp = (st.armor_overflow || 0) * 2;
      const sysPills = [];
      if (st.power_initial > 0) sysPills.push('<span class="badge badge-blue">共有電力 ' + st.power_initial + '</span>');
      if (st.equipment.beam_coat_armor) sysPills.push('<span class="badge badge-blue">塗膜 3（ビーム-4）</span>');
      if (st.equipment.gund_control) sysPills.push('<span class="badge badge-red">GUND パーメット 0〜5</span>');
      if (st.equipment.gn_drive) {
        const gnN = (st.feature_counts && st.feature_counts.gn_drive) || 1;
        sysPills.push('<span class="badge badge-green">GNドライヴ×' + gnN + '（トランザム AP+' + (4 + 2 * gnN) + '/次+' + (2 + 2 * gnN) + '）</span>');
      }
      if (st.equipment.crawler) sysPills.push('<span class="badge badge-amber">キャタピラ走行（荒地AP増なし）</span>');
      if (st.shield_key === 'gatling_shield') sysPills.push('<span class="badge badge-amber">ガトリング・シールド携行（回避-1・パージ可）</span>');
      const bSkillsNow = state.wsRow.pilot.builder_skills || [];
      const partKits = Object.values(state.wsRow.build.parts || {});
      const eraCounts = { uc: 0, another: 0, build: 0 };
      for (const pk of partKits) {
        const ek = state.data.kits[pk] && state.data.kits[pk].era;
        if (ek && eraCounts[ek] !== undefined) eraCounts[ek] += 1;
      }
      const distinctKits = new Set(partKits).size;
      if (bSkillsNow.includes('uc_lore')) sysPills.push('<span class="badge ' + (eraCounts.uc >= 3 ? 'badge-green' : '') + '">宇宙世紀通 ' + (eraCounts.uc >= 3 ? '発動(+2HP)' : eraCounts.uc + '/3部位') + '</span>');
      if (bSkillsNow.includes('another_lore')) sysPills.push('<span class="badge ' + (eraCounts.another >= 3 ? 'badge-green' : '') + '">アナザー通 ' + (eraCounts.another >= 3 ? '発動(+2HP)' : eraCounts.another + '/3部位') + '</span>');
      if (bSkillsNow.includes('build_lore')) sysPills.push('<span class="badge ' + ((eraCounts.build >= 3 || distinctKits >= 3) ? 'badge-green' : '') + '">ビルド通 ' + ((eraCounts.build >= 3 || distinctKits >= 3) ? '発動(+2HP)' : distinctKits + '/3種') + '</span>');
      panel.innerHTML =
        '<div class="summary-kpi">' +
          '<div class="kpi-box"><div class="kpi-label">最大耐久 HP' + (ovHp ? ' (超過+' + ovHp + ')' : '') + '</div><div class="kpi-val">' + st.hp + '</div></div>' +
          '<div class="kpi-box"><div class="kpi-label">初期 AP</div><div class="kpi-val">' + st.ap + '</div></div>' +
          '<div class="kpi-box"><div class="kpi-label">物理 / ビーム装甲</div><div class="kpi-val">' + st.physical + ' / ' + st.beam + '</div></div>' +
          '<div class="kpi-box"><div class="kpi-label">武器枠 / 機能容 / カスタム</div><div class="kpi-val">' + st.used_hands + '/' + (st.hand_slots + st.reserve_slots) + ' ・ ' + st.used_capacity + '/' + st.capacity + ' ・ ' + st.custom_spent + '/' + st.custom_budget + '</div></div>' +
        '</div>' +
        '<div class="stat-pills">' +
          '<span class="badge badge-mono">回避 ' + st.evade + ' (目標' + (7 + st.evade) + (st.evade_overflow ? '・かすり-' + st.evade_overflow : '') + ')</span>' +
          '<span class="badge badge-mono">格闘 ' + st.melee + (st.melee_overflow ? ' (+' + st.melee_overflow + '威力)' : '') + '</span>' +
          '<span class="badge badge-mono">射撃 ' + st.shoot + (st.shoot_overflow ? ' (+' + st.shoot_overflow + '威力)' : '') + '</span>' +
          '<span class="badge badge-mono">盾防 ' + st.guard + (st.guard_overflow >= 2 ? ' (盾耐+' + Math.floor(st.guard_overflow / 2) + ')' : '') + '</span>' +
          '<span class="badge badge-mono">指揮 ' + st.command + (st.command >= 8 ? ' (オーラ+2)' : '') + '</span>' +
          '<span class="badge badge-mono">救援 ' + st.rescue + '</span>' +
        '</div>' +
        (sysPills.length ? '<div class="stat-pills mt-sm">' + sysPills.join('') + '</div>' : '') +
        (sh ? '<div class="enc-card-sub mt-sm"><strong>盾：</strong>' + esc(sh.name) + '（軽減 ' + (sh.power + st.guard) + ' / 耐久 ' + sh.durability + ((sh.tags || []).includes('rack') ? ' / ラック予備+1' : '') + (st.shield_key === 'gatling_shield' ? ' / 回避-1・パージ可' : '') + '）</div>' : '');
    } catch (err) {
      banner.className = 'status-banner err';
      banner.textContent = '⚠ ルールエラー：' + err.message;
      panel.innerHTML = '<p class="muted">上のルールエラーを解消すると最終スペックが表示されます。</p>';
      $('#ws-equipped-summary').innerHTML = '<p class="muted">' + (state.wsRow.build.active || []).map((id) => esc(state.data.equipment[id]?.name || id)).join(' / ') + '</p><p class="muted">ルールエラーを解消すると命中・被害が表示されます。</p>';
    }
    document.querySelectorAll('.workshop-dialog-status').forEach((el) => {
      el.textContent = banner.textContent;
      el.className = 'workshop-dialog-status ' + (banner.className.includes('err') ? 'err' : 'ok');
    });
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
        $('#ud-image-preview').textContent = '未設定';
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
        btn.textContent = '✓ コピーしました';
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
