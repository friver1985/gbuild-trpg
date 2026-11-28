/* Browser + Node.js exact rules engine matching prototype/model.py & economy.py. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GBRules = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STAT_CAP = 8;

  function capSplit(raw, cap) {
    cap = cap == null ? STAT_CAP : cap;
    return raw > cap ? [cap, raw - cap] : [raw, 0];
  }

  function combatRating(raw) {
    return Math.min(raw, STAT_CAP);
  }

  function particleAp(paint) {
    return 0;
  }

  function multistrikeRating(stat, cap) {
    cap = cap == null ? 4 : cap;
    return Math.max(Math.floor(stat / 2), stat - cap);
  }

  function pilotStats(pilot, constants) {
    const [r, t, s] = pilot.fighter;
    const [w, p, i] = pilot.builder;
    const [evade, evade_overflow] = capSplit(r + s);
    const [melee, melee_overflow] = capSplit(r + t);
    const [shoot, shoot_overflow] = capSplit(t + s);
    const [armor, armor_overflow] = capSplit(w + p);
    const [guard, guard_overflow] = capSplit(t + w);
    return {
      evade,
      melee,
      shoot,
      guard,
      command: s + i,
      rescue: r + p,
      armor,
      evade_overflow,
      melee_overflow,
      shoot_overflow,
      guard_overflow,
      armor_overflow,
      hp: armor_overflow * 2,
      ap: 0,
      physical: armor,
      beam: armor,
      physical_overflow: armor_overflow,
      beam_overflow: 0,
      ap_overflow: 0,
      capacity: w + i,
      custom: p + i,
    };
  }

  function toolBonuses(toolKeys, toolsCatalog) {
    const keys = toolKeys || [];
    const seen = new Set();
    const out = { hp: 0, capacity: 0, beam: 0, custom: 0 };
    for (const k of keys) {
      if (!toolsCatalog[k]) throw new Error('未登録のツール: ' + k);
      if (seen.has(k)) throw new Error('同じツールは重複不可');
      seen.add(k);
      for (const stat of ['hp', 'capacity', 'beam', 'custom']) {
        out[stat] += toolsCatalog[k][stat] || 0;
      }
    }
    return out;
  }

  function toolPrice(builderSkills, rawPrice, constants) {
    const disc = constants ? constants.regular_tool_discount : 2000;
    return (builderSkills || []).includes('regular_customer')
      ? Math.max(100, rawPrice - disc)
      : rawPrice;
  }

  function initialBudget(builderSkills, constants) {
    const base = constants ? constants.initial_funds : 3000;
    const back = constants ? constants.backlog_initial_funds : 1000;
    return (builderSkills || []).includes('parents_backlog') ? back : base;
  }

  function initialKitCost(builderSkills, kitPrices) {
    const prices = kitPrices.slice();
    if ((builderSkills || []).includes('parents_backlog') && prices.length > 0) {
      let maxIdx = 0;
      for (let i = 1; i < prices.length; i++) {
        if (prices[i] > prices[maxIdx]) maxIdx = i;
      }
      prices.splice(maxIdx, 1);
    }
    return prices.reduce((a, b) => a + b, 0);
  }

  function packPrice(extraItems, packsCatalog) {
    const counts = {};
    for (const item of extraItems || []) {
      counts[item] = (counts[item] || 0) + 1;
    }
    const keys = Object.keys(counts).filter((k) => counts[k] > 0).sort();
    if (keys.length === 0) return 0;

    const packs = Object.values(packsCatalog);
    const memo = new Map();

    function solve(stateObj) {
      const stateKeys = Object.keys(stateObj).filter((k) => stateObj[k] > 0).sort();
      if (stateKeys.length === 0) return 0;
      const memoKey = stateKeys.map((k) => k + ':' + stateObj[k]).join(',');
      if (memo.has(memoKey)) return memo.get(memoKey);

      let best = null;
      for (const pack of packs) {
        const pCounts = {};
        let coversAny = false;
        for (const it of pack.items) {
          pCounts[it] = (pCounts[it] || 0) + 1;
          if ((stateObj[it] || 0) > 0) coversAny = true;
        }
        if (!coversAny) continue;
        // Exact match rule: every item in pack must exist in remaining counts
        let exactFit = true;
        for (const it of Object.keys(pCounts)) {
          if ((stateObj[it] || 0) < pCounts[it]) {
            exactFit = false;
            break;
          }
        }
        if (!exactFit) continue;
        const next = Object.assign({}, stateObj);
        for (const it of Object.keys(pCounts)) {
          next[it] -= pCounts[it];
          if (next[it] === 0) delete next[it];
        }
        const sub = solve(next);
        if (sub !== null) {
          const cand = pack.price + sub;
          if (best === null || cand < best) best = cand;
        }
      }
      memo.set(memoKey, best);
      return best;
    }
    return solve(counts);
  }

  function partBonuses(slot, mods) {
    const m = mods || {};
    const allowed = new Set(['hp', 'capacity']);
    if (slot === 'body') {
      allowed.add('physical');
      allowed.add('beam');
    }
    let total = 0;
    const out = {};
    for (const [k, v] of Object.entries(m)) {
      if (!allowed.has(k) || !Number.isInteger(v) || v < 1) {
        throw new Error('部位にない性能、または不正な強化量');
      }
      total += v;
      if (k === 'hp') out[k] = v * 4;
      else if (k === 'physical' || k === 'beam') out[k] = Math.floor((v + 1) / 2);
      else out[k] = v;
    }
    if (total > 3) throw new Error('強化は合計＋3まで');
    return out;
  }

  function validatePilot(pilot, initial, data) {
    toolBonuses(pilot.tools || [], data.constants.tools);
    if (!Array.isArray(pilot.fighter) || pilot.fighter.length !== 3 ||
        !Array.isArray(pilot.builder) || pilot.builder.length !== 3) {
      throw new Error('各系統に3能力が必要');
    }
    for (const v of pilot.fighter.concat(pilot.builder)) {
      if (!Number.isInteger(v) || v < 0) throw new Error('能力値は0以上の整数');
    }
    const fSum = pilot.fighter[0] + pilot.fighter[1] + pilot.fighter[2];
    const bSum = pilot.builder[0] + pilot.builder[1] + pilot.builder[2];
    if (initial) {
      const sorted = [fSum, bSum].sort((a, b) => a - b);
      if (sorted[0] !== 3 || sorted[1] !== 5) {
        throw new Error('初期配分は5点／3点（現在 F' + fSum + ' / B' + bSum + '）');
      }
      for (const [arr, sum] of [[pilot.fighter, fSum], [pilot.builder, bSum]]) {
        const cap = sum === 5 ? 3 : 2;
        if (Math.max.apply(null, arr) > cap) {
          throw new Error('初期上限は得意側3、低い側2');
        }
      }
    }
    const stats = pilotStats(pilot, data.constants);
    const statLookup = Object.assign({ paint: pilot.builder[1] }, stats);

    for (const [sum, skills, catalog] of [
      [fSum, pilot.fighter_skills || [], data.fighter_skills],
      [bSum, pilot.builder_skills || [], data.builder_skills],
    ]) {
      if (new Set(skills).size !== skills.length) {
        throw new Error('同じスキルを重複取得できない');
      }
      for (const s of skills) {
        if (!catalog[s]) throw new Error('未登録のスキル: ' + s);
        const reqs = catalog[s].requires || {};
        for (const [st, minVal] of Object.entries(reqs)) {
          if ((statLookup[st] || 0) < minVal) {
            throw new Error('スキル《' + catalog[s].name + '》の能力条件が不足');
          }
        }
        const reqSkill = catalog[s].requires_skill;
        if (reqSkill && !skills.includes(reqSkill)) {
          throw new Error('前提スキル《' + catalog[reqSkill].name + '》が必要');
        }
      }
      const maxSlots = Math.floor(sum / 3);
      if (skills.length > maxSlots) {
        throw new Error('スキル数超過（上限 ' + maxSlots + '個）');
      }
      const slots = [];
      for (let lv = 3; lv <= sum; lv += 3) slots.push(lv);
      const reqLevels = skills.map((s) => catalog[s].level).sort((a, b) => a - b);
      for (const reqLv of reqLevels) {
        const idx = slots.findIndex((sl) => sl >= reqLv);
        if (idx === -1) throw new Error('取得段階より高いスキルが含まれています');
        slots.splice(idx, 1);
      }
    }
  }

  function diceFormulaForWeapon(key, equip, power) {
    if (!equip || !equip.dice) return '';
    const count = equip.dice.count;
    const sides = equip.dice.sides;
    const mean = equip.dice.mean;
    const base = power == null ? equip.damage : power;
    const fixed = base - mean;
    if (fixed > 0) return count + 'd' + sides + '+' + fixed;
    if (fixed < 0) return count + 'd' + sides + fixed;
    return count + 'd' + sides;
  }

  function assemble(row, data) {
    const pilot = row.pilot;
    const build = row.build;
    const initial = row.initial !== false;
    const SLOTS = data.constants.slots;
    const KITS = data.kits;
    const EQUIPMENT = data.equipment;
    const ABILITY_SLOTS = data.constants.ability_slots;

    validatePilot(pilot, initial, data);

    const buildParts = build.parts || {};
    for (const s of SLOTS) {
      if (!buildParts[s] || !KITS[buildParts[s]]) throw new Error('6部位すべてに有効なキットが必要');
    }

    const inventory = {};
    const addInv = (k, n) => { inventory[k] = (inventory[k] || 0) + (n || 1); };
    for (const item of build.extra_items || []) addInv(item, 1);
    for (const kit of build.owned_kits || []) {
      if (!KITS[kit]) throw new Error('未登録キット: ' + kit);
      for (const item of KITS[kit].items) addInv(item, 1);
    }

    const crafted = {};
    for (const pair of (build.crafted_parts || []).concat(build.owned_parts || [])) {
      if (!Array.isArray(pair) || pair.length !== 2 || !KITS[pair[0]] || !SLOTS.includes(pair[1])) {
        throw new Error('自作・所持部位が不正');
      }
      const key = pair[0] + '|' + pair[1];
      crafted[key] = (crafted[key] || 0) + 1;
    }

    const enhanced = {};
    for (const entry of build.enhanced_parts || []) {
      const sig = JSON.stringify(Object.keys(entry.upgrades || {}).sort().map((k) => [k, entry.upgrades[k]]));
      if (!KITS[entry.kit] || !entry.upgrades || Object.keys(entry.upgrades).length === 0) {
        throw new Error('強化部位の在庫が不正');
      }
      partBonuses(entry.slot, entry.upgrades);
      const ek = entry.kit + '|' + entry.slot + '|' + sig;
      enhanced[ek] = (enhanced[ek] || 0) + 1;
    }

    const partUpgrades = build.part_upgrades || {};
    if (initial && ((build.enhanced_parts && build.enhanced_parts.length > 0) || Object.keys(partUpgrades).length > 0)) {
      throw new Error('強化部位はセッション後の製作で取得する');
    }

    const parts = {};
    for (const slot of SLOTS) {
      const kit = buildParts[slot];
      const mods = partUpgrades[slot] || {};
      const modKeys = Object.keys(mods);
      if (modKeys.length > 0) {
        const sig = JSON.stringify(modKeys.slice().sort().map((k) => [k, mods[k]]));
        const ek = kit + '|' + slot + '|' + sig;
        if (!enhanced[ek]) {
          // In browser workshop non-initial mode, allow auto-syncing enhanced_parts
          throw new Error('対応する強化部位を所持していない: ' + data.constants.slot_names[slot]);
        }
      } else if (!(build.owned_kits || []).includes(kit) && !crafted[kit + '|' + slot]) {
        throw new Error('未所持キットの部位: ' + data.constants.slot_names[slot] + '（' + KITS[kit].name + '）');
      }
      const pCopy = JSON.parse(JSON.stringify(KITS[kit].parts[slot]));
      const bonuses = partBonuses(slot, mods);
      for (const [k, amt] of Object.entries(bonuses)) pCopy[k] += amt;
      if (modKeys.length > 0) {
        const sumMod = Object.values(mods).reduce((a, b) => a + b, 0);
        pCopy.name += '＋' + sumMod;
      }
      parts[slot] = pCopy;
      for (const fn of pCopy.functions) addInv(fn, 1);
    }

    const bSkills = pilot.builder_skills || [];
    const fSkills = pilot.fighter_skills || [];
    for (const sk of ['spare_pack', 'absorber']) {
      if (bSkills.includes(sk)) addInv(sk, 1);
    }

    const transplants = build.transplants || {};
    const transplantKeys = Object.keys(transplants);
    if (transplantKeys.length > 0) {
      if (!bSkills.includes('transplant') || transplantKeys.length > 1) {
        throw new Error('機構移植は《機構移植》スキルが必要で1機能まで');
      }
      for (const [feat, slot] of Object.entries(transplants)) {
        if (!SLOTS.includes(slot) || !EQUIPMENT[feat] || !(EQUIPMENT[feat].tags || []).includes('fixed')) {
          throw new Error('移植先または機能が不正');
        }
        let hasOrigin = false;
        for (const kit of build.owned_kits || []) {
          for (const sl of SLOTS) {
            if (KITS[kit].parts[sl].functions.includes(feat)) hasOrigin = true;
          }
        }
        for (const pair of (build.crafted_parts || []).concat(build.owned_parts || [])) {
          if (KITS[pair[0]].parts[pair[1]].functions.includes(feat)) hasOrigin = true;
        }
        for (const entry of build.enhanced_parts || []) {
          if (KITS[entry.kit].parts[entry.slot].functions.includes(feat)) hasOrigin = true;
        }
        if (!hasOrigin) throw new Error('移植元の機能を所持していない');
        inventory[feat] = Math.max(inventory[feat] || 0, 1);
      }
    }

    if (build.signature) {
      if (!bSkills.includes('signature') || !Array.isArray(build.signature) || build.signature.length !== 2) {
        throw new Error('独自カスタム上限には《これが自分のガンプラだ》が必要');
      }
    }
    if (build.camouflage_ready && !bSkills.includes('camouflage')) {
      throw new Error('《地形に合わせた塗装》スキル未取得');
    }

    const active = {};
    for (const k of build.active || []) {
      if (!EQUIPMENT[k]) throw new Error('未登録装備: ' + k);
      active[k] = (active[k] || 0) + 1;
    }
    for (const [k, cnt] of Object.entries(active)) {
      if ((inventory[k] || 0) < cnt) {
        throw new Error('未所持か対応部位のない装備: ' + EQUIPMENT[k].name);
      }
    }

    // Exclusive feature tags (装甲 / 操縦 / 支援) with optional Builder Lv9 hybrid skills
    for (const [slotKey, slotInfo] of Object.entries(ABILITY_SLOTS)) {
      let usedSlot = 0;
      for (const [k, cnt] of Object.entries(active)) {
        if (EQUIPMENT[k].ability_slot === slotKey || (slotInfo.features || []).includes(k)) {
          usedSlot += cnt;
        }
      }
      const effLimit = slotInfo.limit != null
        ? slotInfo.limit + (slotInfo.hybrid_skill && bSkills.includes(slotInfo.hybrid_skill) ? 1 : 0)
        : null;
      if (effLimit != null && usedSlot > effLimit) {
        throw new Error('機能タグ「' + slotInfo.name + '」を持つ機能は' + effLimit + 'つまで（機構移植を含む）');
      }
    }

    const activeKeys = Object.keys(active);
    if (activeKeys.some((k) => {
      const tags = EQUIPMENT[k].tags || [];
      return tags.includes('remote') || tags.includes('psycommu') || tags.includes('gn_bit');
    })) {
      if (!fSkills.includes('spatial_awareness')) {
        throw new Error('オールレンジ兵器の運用にはファイタースキル《空間認識》が必要');
      }
      if (!(active.all_range_unit || active.psycho_frame || active.bit_stave)) {
        throw new Error('オールレンジ兵器の運用には《オールレンジ機構》（または《サイコフレーム》《ビットステイヴ機構》）が必要');
      }
    }
    if ((active.satellite_cannon || active.twin_satellite_cannon) && !active.satellite_system) {
      throw new Error('サテライトシステムが必要');
    }
    if (active.super_mode && !active.mobile_trace) {
      throw new Error('スーパーモードにはモビルトレースが必要');
    }
    let shieldCount = 0;
    for (const [k, cnt] of Object.entries(active)) {
      if (EQUIPMENT[k].kind === 'shield') shieldCount += cnt;
      if (cnt > 1 && EQUIPMENT[k].kind === 'feature' && k !== 'gn_drive') {
        throw new Error('同じ機能の重複は不可: ' + EQUIPMENT[k].name);
      }
    }
    const shieldLimit = active.subarm_mount ? 2 : 1;
    if (shieldCount > shieldLimit) throw new Error('使用可能な盾は' + shieldLimit + '枚まで');

    const stats = pilotStats(pilot, data.constants);
    const tool = toolBonuses(pilot.tools || [], data.constants.tools);
    let capacity = 8 + SLOTS.reduce((acc, s) => acc + parts[s].capacity, 0) + stats.capacity + tool.capacity;
    if (bSkills.includes('mixing') && new Set(Object.values(buildParts)).size >= 3) capacity += 1;

    let used = 0;
    for (const [k, cnt] of Object.entries(active)) {
      if ((EQUIPMENT[k].hands || 0) === 0) used += EQUIPMENT[k].capacity * cnt;
    }
    let transplantExtra = 0;
    for (const feat of transplantKeys) {
      if (active[feat]) transplantExtra += active[feat];
    }
    let packedDiscount = 0;
    if (bSkills.includes('compact_packing')) {
      if (transplantExtra > 0) {
        transplantExtra -= 1;
        packedDiscount = 1;
      } else if (activeKeys.some((x) => (EQUIPMENT[x].ability_slot === 'assist' || x === 'sensor' || x === 'monoeye') && EQUIPMENT[x].capacity >= 1)) {
        used -= 1;
        packedDiscount = 1;
      }
    }
    used += transplantExtra;
    if (used > capacity) throw new Error('機能容量超過 ' + used + '/' + capacity);

    const handSlots = 2 + (active.subarm_mount ? 1 : 0);
    const hasRack = (parts.backpack.functions || []).includes('weapon_rack') || !!active.weapon_rack;
    const rackShields = activeKeys.filter((k) => (EQUIPMENT[k].tags || []).includes('rack')).length;
    const reserveSlots = (hasRack ? 1 : 0) + (active.weapon_container ? 2 : 0) + rackShields;
    let usedHands = 0;
    for (const [k, cnt] of Object.entries(active)) {
      if ((EQUIPMENT[k].hands || 0) > 0) usedHands += EQUIPMENT[k].hands * cnt;
    }
    if (usedHands > handSlots + reserveSlots) {
      throw new Error('武器スロット超過 ' + usedHands + '/' + (handSlots + reserveSlots) + '（手持ち' + handSlots + '＋予備' + reserveSlots + '）');
    }

    let hp = SLOTS.reduce((acc, s) => acc + parts[s].hp, 0) + stats.hp + tool.hp;
    let ap = parts.backpack.ap + stats.ap;
    let physical = parts.body.physical + stats.physical;
    let beam = parts.body.beam + stats.beam + tool.beam;
    if (bSkills.includes('reinforce')) hp += 4;
    if (bSkills.includes('lighten')) { hp -= 4; ap += 1; }
    if (bSkills.includes('surface_coat')) {
      if (!bSkills.includes('painting_sense')) hp -= 2;
      beam += 1;
    }
    if (bSkills.includes('beam_coating')) beam += 2;
    const eraCounts = { uc: 0, another: 0, build: 0 };
    for (const sl of SLOTS) {
      const er = (KITS[buildParts[sl]] && KITS[buildParts[sl]].era) || 'uc';
      eraCounts[er] = (eraCounts[er] || 0) + 1;
    }
    const distinctKits = new Set(SLOTS.map((sl) => buildParts[sl])).size;
    if (bSkills.includes('uc_lore') && eraCounts.uc >= 3) hp += 2;
    if (bSkills.includes('another_lore') && eraCounts.another >= 3) hp += 2;
    if (bSkills.includes('build_lore') && (eraCounts.build >= 3 || distinctKits >= 3)) hp += 2;
    if (active.movable_frame || active.core_block) hp += 4;
    if (active.chobham) { hp += 8; ap -= 1; }
    if (active.full_armor) { physical += 3; ap -= 1; }
    if (active.nanolaminate) beam += 3;

    let budget = stats.custom + tool.custom;
    if (build.particle_coat) {
      if (!bSkills.includes('particle_coat')) throw new Error('《粒子の流れを読む塗膜》未取得');
      budget -= bSkills.includes('painting_sense') ? 1 : 2;
      ap += 1;
    }
    if (budget < 0) throw new Error('カスタム点不足');

    const equipment = {};
    for (const k of activeKeys) {
      const eCopy = JSON.parse(JSON.stringify(EQUIPMENT[k]));
      if (active.photon_battery && eCopy.attribute === 'beam' && (eCopy.kind === 'shooting' || eCopy.kind === 'melee')) {
        eCopy.damage += 1;
      }
      if (transplants[k] && !(packedDiscount && transplantExtra === 0)) {
        eCopy.capacity += 1;
      }
      equipment[k] = eCopy;
    }
    if (active.moonlight_butterfly) {
      equipment.moonlight_wave = JSON.parse(JSON.stringify(EQUIPMENT.moonlight_wave));
    }
    if (active.gatling_shield) {
      equipment.gatling_shield_gun = JSON.parse(JSON.stringify(EQUIPMENT.gatling_shield_gun));
    }

    let spent = 0;
    let dedicatedSpent = 0;
    const customCosts = { damage: 1, accuracy: 2, maximum: 1, power: 2 };
    for (const [k, mods] of Object.entries(build.custom || {})) {
      if (!active[k]) throw new Error('非使用装備へのカスタム: ' + k);
      if (active[k] > 1) throw new Error('同名複数装備のカスタムは対象外');
      const eq = equipment[k];
      let itemSpent = 0;
      for (const [attr, amt] of Object.entries(mods || {})) {
        if (!Number.isInteger(amt) || amt < 0) throw new Error('カスタム量は0以上の整数');
        if (amt === 0) continue;
        if (!(attr in customCosts)) throw new Error('未対応カスタム項目: ' + attr);
        const cost = customCosts[attr] * amt;
        const limit = (build.signature && build.signature[0] === k && build.signature[1] === attr) ? 4 : 2;
        if (cost > limit) throw new Error('同じ装備の同じ項目へのカスタム上限を超過');
        const targetEq = (k === 'gatling_shield' && (attr === 'damage' || attr === 'accuracy' || attr === 'maximum'))
          ? equipment.gatling_shield_gun
          : eq;
        if (attr === 'power' && eq.kind !== 'shield') throw new Error('盾性能は盾のみ');
        if ((attr === 'damage' || attr === 'accuracy') && targetEq.kind !== 'shooting' && targetEq.kind !== 'melee') {
          throw new Error('武器性能は武器のみ');
        }
        if (attr === 'maximum' && targetEq.kind !== 'shooting') throw new Error('射程延長は射撃のみ');
        if (!(attr in targetEq)) throw new Error('該当する性能がない');
        targetEq[attr] += amt;
        itemSpent += cost;
      }
      if (k === build.dedicated) {
        if (!bSkills.includes('custom_weapon')) throw new Error('《専用武装の作り込み》未取得');
        dedicatedSpent = Math.min(2, itemSpent);
      }
      spent += itemSpent;
    }
    if (spent - dedicatedSpent > budget) {
      throw new Error('カスタム点超過（' + (spent - dedicatedSpent) + '/' + budget + '）');
    }
    if (hp < 1 || ap < 1) throw new Error('機体耐久・APが不足');

    const shieldKeys = activeKeys.filter((k) => equipment[k].kind === 'shield');
    const shieldKey = shieldKeys.length
      ? shieldKeys.slice().sort((a, b) => (equipment[b].power - equipment[a].power) || (equipment[a].hands - equipment[b].hands))[0]
      : null;
    if ((equipment.spare_pack || equipment.absorber) && !shieldKey) {
      throw new Error('盾用機構には使用可能な盾が必要');
    }
    if (shieldKey) {
      if (shieldKeys.length > 1 || active[shieldKey] > 1) {
        equipment[shieldKey].durability = shieldKeys.reduce((acc, k) => acc + equipment[k].durability * active[k], 0);
        equipment[shieldKey].hands = Math.min.apply(null, shieldKeys.map((k) => equipment[k].hands));
      }
      if (bSkills.includes('shield_craft')) {
        equipment[shieldKey].durability += 1;
      }
      if (stats.guard_overflow >= 2) {
        equipment[shieldKey].durability += Math.floor(stats.guard_overflow / 2);
      }
    }

    // Recompute dice formulas after custom / photon_battery damage adjustments
    for (const [k, eq] of Object.entries(equipment)) {
      if (eq.dice) {
        eq.dice = Object.assign({}, eq.dice, {
          fixed: eq.damage - eq.dice.mean,
          formula: diceFormulaForWeapon(k, eq, eq.damage),
        });
      }
    }

    // Initial purchase budget check (matches workshop.validate_row)
    let budgetInfo = null;
    if (initial) {
      const funds = initialBudget(bSkills, data.constants);
      const kitCost = initialKitCost(bSkills, (build.owned_kits || []).map((k) => KITS[k].price));
      const tCost = (pilot.tools || []).reduce((acc, tk) => acc + toolPrice(bSkills, data.constants.tools[tk].price, data.constants), 0);
      const pCost = packPrice(build.extra_items || [], data.constants.packs);
      if (pCost === null) throw new Error('初期の追加品は販売セット（パック）から選んでください');
      const totalCost = kitCost + tCost + pCost;
      budgetInfo = { funds, kitCost, toolCost: tCost, packCost: pCost, totalCost, remaining: funds - totalCost };
      if (totalCost > funds) {
        throw new Error('初期資金超過：' + totalCost.toLocaleString() + '円／' + funds.toLocaleString() + '円');
      }
    }

    const powerInitial =
      (active.phase_shift ? 4 : 0) +
      (active.trans_phase ? 2 : 0) +
      (active.femtech_armor ? 4 : 0) +
      (active.geschmeidig_panzer ? 2 : 0);

    return {
      name: build.name,
      pilot: pilot.name,
      hp,
      ap,
      physical,
      beam,
      capacity,
      used_capacity: used,
      hand_slots: handSlots,
      reserve_slots: reserveSlots,
      used_hands: usedHands,
      custom_budget: budget,
      custom_spent: spent - dedicatedSpent,
      equipment,
      active_counts: active,
      power_initial: powerInitial,
      gn_drive_count: active.gn_drive || 0,
      shield_key: shieldKey,
      camouflage_ready: !!build.camouflage_ready,
      camouflage_uses: build.camouflage_ready ? (bSkills.includes('painting_sense') ? 2 : 1) : 0,
      evade: stats.evade,
      melee: stats.melee,
      shoot: stats.shoot,
      guard: stats.guard,
      command: stats.command,
      rescue: stats.rescue,
      armor: stats.armor,
      evade_overflow: stats.evade_overflow,
      melee_overflow: stats.melee_overflow,
      shoot_overflow: stats.shoot_overflow,
      guard_overflow: stats.guard_overflow,
      armor_overflow: stats.armor_overflow,
      physical_overflow: stats.physical_overflow,
      beam_overflow: stats.beam_overflow,
      ap_overflow: stats.ap_overflow,
      budgetInfo,
      inventory,
    };
  }

  return {
    combatRating,
    particleAp,
    multistrikeRating,
    pilotStats,
    toolBonuses,
    toolPrice,
    initialBudget,
    initialKitCost,
    packPrice,
    partBonuses,
    validatePilot,
    diceFormulaForWeapon,
    assemble,
  };
});
