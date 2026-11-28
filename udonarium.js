/* Standard Udonarium / Lily / Fly character piece (.zip) builder with zero external dependencies. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GBUdonarium = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function escapeXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function formatSigned(n) {
    return n >= 0 ? '+' + n : String(n);
  }

  function multistrike(stat) {
    return Math.max(Math.floor(stat / 2), stat - 4);
  }

  function buildChatPalette(row, stats, data, opts) {
    const pilot = row.pilot;
    const fSkills = pilot.fighter_skills || [];
    const bSkills = pilot.builder_skills || [];
    const lines = [];

    lines.push('=== 攻撃（命中 2d6 / ダメージ多面体ダイス） ===');
    const weapons = Object.entries(stats.equipment).filter(
      ([, eq]) => eq.kind === 'shooting' || eq.kind === 'melee'
    );

    for (const [key, eq] of weapons) {
      const isMelee = eq.kind === 'melee';
      const baseStat = isMelee ? stats.melee : stats.shoot;
      const overflowDmg = isMelee ? (stats.melee_overflow || 0) : (stats.shoot_overflow || 0);
      const hitMod = baseStat + (eq.accuracy || 0);
      const attrJa = eq.attribute === 'beam' ? 'ビーム' : '物理';
      const tags = eq.tags || [];
      const tagNotes = [];
      if (overflowDmg > 0) tagNotes.push('超過威力+' + overflowDmg);
      if (tags.includes('spread')) tagNotes.push('散弾:相手装甲2倍');
      if (tags.includes('remote') || tags.includes('psycommu') || tags.includes('gn_bit')) tagNotes.push('オールレンジ:遮蔽無視');
      if (eq.hands >= 2) tagNotes.push('両手:盾軽減半減');
      if (tags.includes('snare')) tagNotes.push('拘束:次移動AP+2');
      if (tags.includes('one_shot')) tagNotes.push('1試合1回');
      const noteStr = tagNotes.length ? '・' + tagNotes.join('・') : '';
      const totalDmg = eq.damage + overflowDmg;
      const formula = eq.dice
        ? (eq.dice.count + 'd' + eq.dice.sides + ((totalDmg - eq.dice.mean) > 0 ? '+' + (totalDmg - eq.dice.mean) : (totalDmg - eq.dice.mean) < 0 ? String(totalDmg - eq.dice.mean) : ''))
        : String(totalDmg);
      const cat = eq.dice ? eq.dice.category : '';

      lines.push(
        '2d6' + formatSigned(hitMod) + ' 【' + eq.name + '】命中（射程' + eq.minimum + '-' + eq.maximum + ' / ' + eq.ap + 'AP）'
      );
      lines.push(
        formula + ' 【' + eq.name + '】ダメージ（' + attrJa + (cat ? '・' + cat : '') + noteStr + '）'
      );

      // Derived skill commands
      if (!isMelee && fSkills.includes('double_shot') && tags.includes('rapid')) {
        const mMod = multistrike(baseStat) + (eq.accuracy || 0);
        lines.push('2d6' + formatSigned(mMod) + ' 【' + eq.name + '・2連射】命中（' + Math.ceil(eq.ap * 1.5) + 'AP・同対象2発）');
      }
      if (!isMelee && fSkills.includes('aimed_shot')) {
        lines.push('2d6' + formatSigned(hitMod + 2) + ' 【' + eq.name + '・狙い撃ち】命中（' + (eq.ap + 2) + 'AP）');
      }
      if (!isMelee && fSkills.includes('long_range_snipe') && !tags.includes('remote') && !tags.includes('psycommu') && !tags.includes('gn_bit')) {
        lines.push('2d6' + formatSigned(hitMod + 1) + ' 【' + eq.name + '・遠距離狙撃】命中（射程' + eq.minimum + '-' + (eq.maximum + 2) + '・距離5+補正込 / ' + (eq.ap + 2) + 'AP）');
      }
      if (!isMelee && fSkills.includes('precision_shot')) {
        lines.push('2d6' + formatSigned(hitMod) + ' 【' + eq.name + '・精密射撃】命中（回避目標超過分を威力加算・最大+5 / ' + (eq.ap + 2) + 'AP）');
      }
      if (!isMelee && fSkills.includes('all_range_assault') && (tags.includes('remote') || tags.includes('psycommu') || tags.includes('gn_bit'))) {
        lines.push('2d6' + formatSigned(hitMod + 2) + ' 【' + eq.name + '・オールレンジ包囲】命中（盾軽減-3 / ' + (eq.ap + 2) + 'AP）');
      }
      if (!isMelee && fSkills.includes('multi_lock') && !tags.includes('one_shot') && !tags.includes('area')) {
        const mMod = multistrike(baseStat) + (eq.accuracy || 0);
        lines.push('2d6' + formatSigned(mMod) + ' 【' + eq.name + '・マルチロック】命中（' + Math.ceil(eq.ap * 1.5) + 'AP・異なる敵2機へ各1発）');
      }
      if (isMelee && fSkills.includes('melee_combo')) {
        const mMod = multistrike(baseStat) + (eq.accuracy || 0);
        lines.push('2d6' + formatSigned(mMod) + ' 【' + eq.name + '・連続斬り】命中（' + Math.ceil(eq.ap * 1.5) + 'AP・2回）');
      }
      if (isMelee && fSkills.includes('power_strike')) {
        const psTotal = eq.damage + overflowDmg + 6;
        const psFormula = eq.dice
          ? (eq.dice.count + 'd' + eq.dice.sides + formatSigned(psTotal - eq.dice.mean))
          : String(psTotal);
        lines.push('2d6' + formatSigned(hitMod) + ' 【' + eq.name + '・渾身の一撃】命中（' + (eq.ap + 2) + 'AP）');
        lines.push(psFormula + ' 【' + eq.name + '・渾身の一撃】ダメージ（' + attrJa + '・威力+6' + (overflowDmg ? '・超過+' + overflowDmg : '') + '）');
      }
    }

    if (fSkills.includes('full_open_attack')) {
      lines.push('2d6' + formatSigned(stats.shoot - 2) + ' 【フルオープンアタック】8AP・1試合1回・単体へ射撃最大3種を各1発（命中:射撃-2／回避-1・各武器の命中補正を加算）');
    }
    if (fSkills.includes('full_weapon_combo')) {
      lines.push('2d6' + formatSigned(stats.melee - 2) + ' 【フルウェポンコンビネーション・格闘】8AP・1試合1回・隣接1体へ格闘＋射撃最大3種を各1発（命中-2・移動不可）');
      lines.push('2d6' + formatSigned(stats.shoot - 2) + ' 【フルウェポンコンビネーション・射撃】各射撃武器1発（命中:射撃-2＋武器命中）');
    }
    if (fSkills.includes('multi_lock_attack')) {
      lines.push('2d6' + formatSigned(stats.shoot - 2) + ' 【マルチロックアタック】8AP・1試合1回・異なる敵2〜4機へ異なる射撃武器各1発（命中:射撃-2＋武器命中）');
    }

    if (fSkills.includes('shield_bash') && stats.shield_key) {
      const sh = stats.equipment[stats.shield_key];
      const dmg = 14 + sh.power;
      const fixed = dmg - 18; // 4d8 mean = 18
      const bashFormula = fixed > 0 ? '4d8+' + fixed : fixed < 0 ? '4d8' + fixed : '4d8';
      lines.push('2d6' + formatSigned(stats.melee) + ' 【シールドバッシュ】命中（5AP・命中時敵AP-2・盾耐久-1）');
      lines.push(bashFormula + ' 【シールドバッシュ】ダメージ（物理・標準格闘）');
    }

    lines.push('');
    lines.push('=== 防御・支援・システム ===');
    lines.push('回避目標値：' + (7 + stats.evade) + '（遮蔽+2で' + (9 + stats.evade) + (stats.evade_overflow ? '／かすり軽減-' + stats.evade_overflow : '') + '）');
    if (stats.shield_key) {
      const sh = stats.equipment[stats.shield_key];
      const block = sh.power + stats.guard;
      const purgeNote = stats.shield_key === 'gatling_shield' ? '／携行中回避-1・1APパージまたは破壊で回避-1解除＆機関砲使用不可' : '';
      lines.push('盾防御（目標値7）：軽減' + block + '（両手武器は半減' + Math.floor(block / 2) + '／盾耐久' + sh.durability + purgeNote + '）');
    }
    if (stats.power_initial > 0) {
      const pTags = [];
      if (stats.equipment.phase_shift) pTags.push('PS装甲(物理-6・被弾/ラウンド末-1)');
      if (stats.equipment.trans_phase) pTags.push('トランスフェイズ(物理-6・被弾時のみ-1)');
      if (stats.equipment.femtech_armor) pTags.push('フェムテク(ビーム-6・被弾/ラウンド末-1)');
      if (stats.equipment.geschmeidig_panzer) pTags.push('パンツァー(対ビーム射撃回避+3・自ビーム射撃遮蔽無視・被標的/ラウンド末-1)');
      lines.push('【共有電力 ' + stats.power_initial + '】' + pTags.join(' ／ '));
    }
    if (stats.equipment.beam_coat_armor) {
      lines.push('【耐ビームコーティング外装】塗膜3（ビーム被弾時軽減-4＆塗膜-1）');
    }
    if (stats.equipment.gund_control) {
      lines.push('【GUNDフォーマット】パーメットスコア0〜5（起動X AP・負荷+X・全武器+スコア・ラウンド末HP-スコア［戦闘不能あり］・再出撃後も維持）');
    }
    if (stats.equipment.gn_drive) {
      const gnCount = (stats.feature_counts && stats.feature_counts.gn_drive) || 1;
      lines.push('【トランザム（GNドライヴ' + gnCount + '基）】1試合1回・負荷+' + gnCount + '・即座AP+' + (4 + 2 * gnCount) + '・次ラウンドAP+' + (2 + 2 * gnCount));
    }
    if (stats.equipment.crawler) {
      lines.push('【キャタピラ走行】荒地進入時の追加APなし');
    }
    if (fSkills.includes('observe')) {
      const bonusRange = fSkills.includes('tactical_eye') ? 1 : 0;
      const sensorRange = stats.equipment.sensor ? 1 : 0;
      const range = stats.command + sensorRange + bonusRange;
      lines.push('【指揮支援】常時AP0・範囲' + range + 'ヘクス内の味方命中+2' + (stats.command >= 8 ? '・威力+2' : ''));
    }
    if (fSkills.includes('cover_ally')) {
      const reach = Math.max(1, stats.rescue);
      lines.push('【かばう】反応AP0・1ラウンド1回・救援距離' + reach + 'ヘクス');
    }
    if (fSkills.includes('rapid_reentry')) {
      lines.push('【戦線急行】ラウンド1および再出撃ラウンドの初回移動AP-3（最低1・荒地無視）');
    }
    if (opts && opts.spiritsNote) {
      lines.push('【チーム切り札メモ】' + opts.spiritsNote);
    }

    lines.push('');
    lines.push('=== ミドルフェイズ・アフタープレイ ===');
    const [r, t, s] = pilot.fighter;
    const [w, p, i] = pilot.builder;
    lines.push('2d6+' + r + ' 【ミドル判定：反応】目標9');
    lines.push('2d6+' + t + ' 【ミドル判定：技量】目標9');
    lines.push('2d6+' + s + ' 【ミドル判定：戦術】目標9');
    lines.push('2d6+' + w + ' 【ミドル判定：工作】目標9');
    lines.push('2d6+' + p + ' 【ミドル判定：塗装】目標9');
    lines.push('2d6+' + i + ' 【ミドル判定：発想】目標9');
    const maintMod = bSkills.includes('careful_maintenance') ? '+1' : '';
    const endurNote = fSkills.includes('endurance') ? '・我慢強い:負荷-1' : '';
    const maintLabel = bSkills.includes('careful_maintenance') ? '整備上手+1' + endurNote : (endurNote ? '我慢強い:負荷-1' : '通常');
    lines.push('2d6' + maintMod + ' 【セッション末・破損判定（' + maintLabel + '／全6部位に-機体負荷）】2以下全損(5IAP) / 3=3 / 4-5=2 / 6-7=1 / 8以上無傷');
    lines.push('1d6 【セッション末・成長判定】1反応 2技量 3戦術 4工作 5塗装 6発想（＋反対側から自由1）');

    return lines.join('\n');
  }

  function buildCharacterXml(row, stats, data, opts) {
    opts = opts || {};
    const pilot = row.pilot;
    const build = row.build;
    const displayName = opts.displayName || (build.name + '（' + pilot.name + '）');
    const size = opts.size || 1;
    const imageId = opts.imageId || 'none_icon';
    const shieldDur = stats.shield_key ? stats.equipment[stats.shield_key].durability : 0;
    const shieldName = stats.shield_key ? stats.equipment[stats.shield_key].name : 'なし';

    const partsText = data.constants.slots.map((sl) => {
      const kitId = build.parts[sl];
      const kitName = data.kits[kitId] ? data.kits[kitId].name : kitId;
      const upg = (build.part_upgrades || {})[sl];
      const upgStr = upg && Object.keys(upg).length
        ? ' [' + Object.entries(upg).map(([k, v]) => k + '+' + v).join(',') + ']'
        : '';
      return data.constants.slot_names[sl] + '：' + kitName + upgStr;
    }).join('\n');

    const equipText = Object.entries(stats.equipment).map(([, eq]) => {
      if (eq.kind === 'shooting' || eq.kind === 'melee') {
        const f = eq.dice ? eq.dice.formula : String(eq.damage);
        return eq.name + '（威力' + eq.damage + ' [' + f + '] / 命中' + formatSigned(eq.accuracy || 0) + ' / 射程' + eq.minimum + '-' + eq.maximum + ' / ' + eq.ap + 'AP）';
      }
      if (eq.kind === 'shield') {
        return eq.name + '（性能' + eq.power + ' / 耐久' + eq.durability + '）';
      }
      return eq.name + '（機能）';
    }).join('\n');

    const fSkillText = (pilot.fighter_skills || []).map((k) => {
      const sk = data.fighter_skills[k];
      return sk ? '《' + sk.name + '》' : k;
    }).join(' ') || 'なし';

    const bSkillText = (pilot.builder_skills || []).map((k) => {
      const sk = data.builder_skills[k];
      return sk ? '《' + sk.name + '》' : k;
    }).join(' ') || 'なし';

    const palette = buildChatPalette(row, stats, data, opts);

    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<character location.name="table" location.x="0" location.y="0" posZ="0" rotate="0" roll="0">',
      '  <data name="character">',
      '    <data name="image">',
      '      <data type="image" name="imageIdentifier">' + escapeXml(imageId) + '</data>',
      '    </data>',
      '    <data name="common">',
      '      <data name="name">' + escapeXml(displayName) + '</data>',
      '      <data name="size">' + escapeXml(size) + '</data>',
      '    </data>',
      '    <data name="detail">',
      '      <data name="リソース">',
      '        <data type="numberResource" currentValue="' + stats.hp + '" name="耐久">' + stats.hp + '</data>',
      '        <data type="numberResource" currentValue="' + stats.ap + '" name="AP">' + stats.ap + '</data>',
      '        <data type="numberResource" currentValue="' + shieldDur + '" name="盾耐久">' + shieldDur + '</data>',
      (stats.power_initial > 0 ? '        <data type="numberResource" currentValue="' + stats.power_initial + '" name="電力">' + stats.power_initial + '</data>' : ''),
      (stats.equipment.beam_coat_armor ? '        <data type="numberResource" currentValue="3" name="塗膜">3</data>' : ''),
      (stats.equipment.gund_control ? '        <data type="numberResource" currentValue="0" name="パーメットスコア">5</data>' : ''),
      '        <data type="numberResource" currentValue="0" name="機体負荷">10</data>',
      '        <data type="numberResource" currentValue="1" name="切り札残">1</data>',
      '      </data>',
      '      <data name="戦闘性能">',
      '        <data name="回避">' + stats.evade + '</data>',
      '        <data name="格闘">' + stats.melee + '</data>',
      '        <data name="射撃">' + stats.shoot + '</data>',
      '        <data name="盾防御">' + stats.guard + '</data>',
      '        <data name="指揮">' + stats.command + '</data>',
      '        <data name="救援">' + stats.rescue + '</data>',
      '        <data name="物理装甲">' + stats.physical + '</data>',
      '        <data name="ビーム装甲">' + stats.beam + '</data>',
      '        <data name="装備盾">' + escapeXml(shieldName) + '</data>',
      '      </data>',
      '      <data name="基礎能力">',
      '        <data name="パイロット">' + escapeXml(pilot.name) + '</data>',
      '        <data name="F能力(反/技/戦)">' + pilot.fighter.join(' / ') + '</data>',
      '        <data name="B能力(工/塗/発)">' + pilot.builder.join(' / ') + '</data>',
      '        <data name="容量">' + stats.used_capacity + ' / ' + stats.capacity + '</data>',
      '        <data name="カスタム点">' + stats.custom_spent + ' / ' + stats.custom_budget + '</data>',
      '      </data>',
      '      <data name="機体・スキル">',
      '        <data type="note" name="6部位構成">' + escapeXml(partsText) + '</data>',
      '        <data type="note" name="搭載装備">' + escapeXml(equipText) + '</data>',
      '        <data type="note" name="Fスキル">' + escapeXml(fSkillText) + '</data>',
      '        <data type="note" name="Bスキル">' + escapeXml(bSkillText) + '</data>',
      (opts.spiritsNote ? '        <data type="note" name="切り札メモ">' + escapeXml(opts.spiritsNote) + '</data>' : ''),
      '      </data>',
      '    </data>',
      '  </data>',
      '  <chat-palette dicebot="DiceBot">' + escapeXml(palette) + '</chat-palette>',
      '</character>',
    ].filter(Boolean).join('\n');
  }

  // Zero-dependency CRC32 & Store-mode PKZIP builder (UTF-8 filenames, works in Browser + Node)
  const CRC_TABLE = (function () {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    return Uint8Array.from(Buffer.from(str, 'utf8'));
  }

  function createZip(entries) {
    // entries: [{ name: 'data.xml', data: Uint8Array }]
    const locals = [];
    const centrals = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = utf8Bytes(entry.name);
      const dataBytes = entry.data instanceof Uint8Array ? entry.data : utf8Bytes(String(entry.data));
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local File Header (30 bytes + name)
      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); // signature
      lv.setUint16(4, 20, true);         // version needed
      lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
      lv.setUint16(8, 0, true);          // method 0 (store)
      lv.setUint16(10, 0, true);         // mod time
      lv.setUint16(12, 0x5421, true);    // mod date
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      // Central Directory Header (46 bytes + name)
      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);

      locals.push(local, dataBytes);
      centrals.push(central);
      offset += local.length + dataBytes.length;
    }

    const centralSize = centrals.reduce((a, b) => a + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + eocd.length;
    const result = new Uint8Array(totalLen);
    let pos = 0;
    for (const chunk of locals) { result.set(chunk, pos); pos += chunk.length; }
    for (const chunk of centrals) { result.set(chunk, pos); pos += chunk.length; }
    result.set(eocd, pos);
    return result;
  }

  function buildUdonariumZip(row, stats, data, opts) {
    opts = opts || {};
    const xml = buildCharacterXml(row, stats, data, opts);
    const entries = [{ name: 'data.xml', data: utf8Bytes(xml) }];
    if (opts.imageBytes && opts.imageId && opts.imageExt) {
      entries.push({ name: opts.imageId + '.' + opts.imageExt, data: opts.imageBytes });
    }
    return { xml, palette: buildChatPalette(row, stats, data, opts), zipBytes: createZip(entries) };
  }

  return {
    buildChatPalette,
    buildCharacterXml,
    createZip,
    buildUdonariumZip,
  };
});
