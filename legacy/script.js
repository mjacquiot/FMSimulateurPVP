// --- LOGIC & MATH ---

let modes = {
    p1: { dmg: 'calc', hp: 'calc', range: 'cac' },
    p2: { dmg: 'calc', hp: 'calc', range: 'dist' }
};

// Tier system
const SKILL_TIERS = {
    1: ['arrows', 'meat', 'shout'],
    2: ['berserk', 'cannonbarrage', 'shuriken'],
    3: ['buff', 'rainofarrows', 'thorns'],
    4: ['bomb', 'meteorite', 'morale'],
    5: ['lightning', 'stampede', 'worm'],
    6: ['drone', 'highermorale', 'straferun']
};

function onTierChange(prefix) {
    const tier = parseInt(document.getElementById(`${prefix}-tier`)?.value || '6');
    const skills = SKILL_TIERS[tier] || SKILL_TIERS[6];
    for (let i = 0; i < 3; i++) {
        let sel = document.getElementById(`${prefix}-skill${i + 1}-id`);
        if (sel) sel.value = skills[i];
    }
    saveAndCalc();
}

function getUseSkills() {
    const el = document.getElementById('g-use-skills');
    return el ? el.checked : true;
}
function getUseRegen() {
    const el = document.getElementById('g-use-regen');
    return el ? el.checked : true;
}

function setRange(player, type) {
    modes[player].range = type;
    document.getElementById(`${player}-range-cac`).classList.toggle('active', type === 'cac');
    document.getElementById(`${player}-range-dist`).classList.toggle('active', type === 'dist');
    saveAndCalc();
}

function getNum(id) {
    let val = parseFloat(document.getElementById(id)?.value) || 0;
    let unitEl = document.getElementById(id + '-unit');
    let unit = unitEl ? (parseFloat(unitEl.value) || 1) : 1;
    return val * unit;
}

function getPlayerStats(prefix) {
    const player = prefix;
    const global = getGlobalSettings();
    const type = modes[player].range;

    const stats = {
        windup: type === 'cac' ? global.cacWindup : global.distWindup,
        recovery: type === 'cac' ? global.cacRecovery : global.distRecovery,
        fixedInt: type === 'cac' ? global.cacFixed : global.distFixed,
        doubleDelay: type === 'cac' ? global.cacDouble : global.distDouble,
        pvit: getNum(prefix + '-pvit') / 100,
        ccc: getNum(prefix + '-ccc') / 100,
        dcc: getNum(prefix + '-dcc') / 100,
        block: getUseBlock() ? getNum(prefix + '-block') / 100 : 0,
        ls: getNum(prefix + '-ls') / 100,
        dc: getNum(prefix + '-dc') / 100,
        range: type === 'cac' ? global.rangeCac : global.rangeDist,
        regen: getUseRegen() ? getNum(prefix + '-regen') / 100 : 0,
        baseDmg: getNum(prefix + '-base'),
        pdegat: getNum(prefix + '-pdegat') / 100,
        hpTotal: getNum(prefix + '-hp'),
        php: getNum(prefix + '-php') / 100
    };

    // Regen per second = hpTotal (before mult) * regen%
    stats.regenPerSec = stats.hpTotal * stats.regen;

    let ascLevel = parseInt(document.getElementById(`${prefix}-ascension`)?.value || '0');
    let ascMult = ASCENSION_MULTS[ascLevel] || 1;
    let sdmg = getNum(prefix + '-sdmg') / 100;
    let scdr = getNum(prefix + '-scdr') / 100;

    stats.ascLevel = ascLevel;
    stats.ascMult = ascMult;
    stats.sdmg = sdmg;
    stats.scdr = scdr;

    stats.skills = [];
    if (getUseSkills()) {
        for (let i = 1; i <= 3; i++) {
            let skillId = document.getElementById(`${prefix}-skill${i}-id`)?.value || 'none';
            if (skillId !== 'none' && SKILLS_DB[skillId]) {
                let base = SKILLS_DB[skillId];
                let isDot = base.dur > 0 && base.dmg > 0;
                stats.skills.push({
                    id: skillId,
                    name: base.name,
                    cd: base.cd * (1 - scdr),
                    dur: base.dur,
                    dmg: base.dmg * ascMult * (1 + sdmg),
                    hp: base.hp * ascMult,
                    isDot: isDot,
                    nextCastTime: 3, // 3s initial delay
                    activeBuffEnd: 0,
                    dotEnd: 0,
                    lastDotTick: 0
                });
            }
        }
    }

    return stats;
}

function getGlobalSettings() {
    return {
        arenaSize: getNum('g-arena-size'),
        moveSpeed: getNum('g-move-speed'),
        hpMult: getNum('g-hp-mult'),
        cacWindup: getNum('g-cac-windup'),
        cacRecovery: getNum('g-cac-recovery'),
        cacFixed: getNum('g-cac-fixed'),
        cacDouble: getNum('g-cac-double'),
        distWindup: getNum('g-dist-windup'),
        distRecovery: getNum('g-dist-recovery'),
        distFixed: getNum('g-dist-fixed'),
        distDouble: getNum('g-dist-double'),
        rangeCac: getNum('g-range-cac'),
        rangeDist: getNum('g-range-dist'),
        spellStart: getNum('g-spell-start'),
        spellDur: getNum('g-spell-dur'),
        spellAtk: getNum('g-spell-atk'),
        spellHp: getNum('g-spell-hp')
    };
}

function computeTheoretics(s) {
    const spd = 1 + s.pvit;
    const t_norm = (s.windup + s.recovery) / spd + s.fixedInt;
    const t_extra_double = s.doubleDelay / spd;

    // Probabilités de double coup (Bridé à 100% au total - MAJ 2026-05-15)
    const p_double = Math.min(1.0, s.dc);
    const avg_hits = 1 + p_double;
    const t_avg = t_norm + (p_double * t_extra_double);

    const atk_s = avg_hits / t_avg;
    const d_base = s.baseDmg;
    const d_cc = d_base * (1.2 + s.dcc);
    const d_coup_solo = d_base * (1 - s.ccc) + d_cc * s.ccc;
    const block_mult = 1 - s.block;

    const dps_s_base = d_base * atk_s * block_mult * (1 - s.ccc);
    const dps_s_cc = d_cc * atk_s * block_mult * s.ccc;
    const dps_total = dps_s_base + dps_s_cc;
    const survie = dps_total * s.ls;

    return { atk_s, d_base, d_cc, d_coup: d_coup_solo * avg_hits, dps_s_base, dps_s_cc, dps_total, survie };
}

function updateUI(prefix, res) {
    document.getElementById(prefix + '-c-atk').innerText = res.atk_s.toFixed(4);
    document.getElementById(prefix + '-c-dbase').innerText = formatNumber(res.d_base);
    document.getElementById(prefix + '-c-dcc').innerText = formatNumber(res.d_cc);
    document.getElementById(prefix + '-c-dtot').innerText = formatNumber(res.d_coup);
    document.getElementById(prefix + '-c-dps-b').innerText = formatNumber(res.dps_s_base);
    document.getElementById(prefix + '-c-dps-c').innerText = formatNumber(res.dps_s_cc);
    document.getElementById(prefix + '-c-dps-t').innerText = formatNumber(res.dps_total);
    document.getElementById(prefix + '-c-surv').innerText = formatNumber(res.survie);
}

function setCompoundNum(id, val) {
    let el = document.getElementById(id);
    let unitEl = document.getElementById(id + '-unit');
    if (el && unitEl) {
        let currentUnit = parseFloat(unitEl.value) || 1;
        el.value = parseFloat((val / currentUnit).toFixed(2));
    } else if (el) {
        el.value = parseFloat(val.toFixed(2));
    }
}

function saveAndCalc() {
    const data = { modes: modes };
    document.querySelectorAll('.persist').forEach(el => {
        if (el.type === 'checkbox') data[el.id] = el.checked;
        else data[el.id] = el.value;
    });
    localStorage.setItem('forge_master_v4', JSON.stringify(data));
    toggleFeatureUI();
    const p1 = getPlayerStats('p1');
    const p2 = getPlayerStats('p2');
    updateUI('p1', computeTheoretics(p1));
    updateUI('p2', computeTheoretics(p2));
}

function loadSaved() {
    const raw = localStorage.getItem('forge_master_v4');
    if (raw) {
        const data = JSON.parse(raw);
        applyConfig(data);
        
        // MAJ FORCÉE: Si l'utilisateur a de vieilles valeurs sauvegardées pour les rolls,
        // on les force aux nouvelles limites du patch (DC: 20, DCC: 80).
        let updated = false;
        let elDc = document.getElementById('g-roll-dc');
        if (elDc && parseFloat(elDc.value) > 20) {
            elDc.value = 20;
            updated = true;
        }
        let elDcc = document.getElementById('g-roll-dcc');
        if (elDcc && parseFloat(elDcc.value) > 80) {
            elDcc.value = 80;
            updated = true;
        }
        if (updated) saveAndCalc();
    } else {
        // Init tiers on first load
        onTierChange('p1');
        onTierChange('p2');
        saveAndCalc();
    }
}

function applyConfig(data) {
    if (data.modes) {
        modes = data.modes;
        // Migration for player modes
        ['p1', 'p2'].forEach(p => {
            if (data.modes[p]) {
                if (data.modes[p].dmg === 'direct') {
                    const directDmgKey = `${p}-direct-dmg`;
                    const directDmgUnitKey = `${p}-direct-dmg-unit`;
                    if (data[directDmgKey] !== undefined) {
                        data[`${p}-base`] = data[directDmgKey];
                        if (data[directDmgUnitKey] !== undefined) {
                            data[`${p}-base-unit`] = data[directDmgUnitKey];
                        }
                    }
                }
                if (data.modes[p].hp === 'direct') {
                    const directHpKey = `${p}-direct-hp`;
                    const directHpUnitKey = `${p}-direct-hp-unit`;
                    if (data[directHpKey] !== undefined) {
                        data[`${p}-hp`] = data[directHpKey];
                        if (data[directHpUnitKey] !== undefined) {
                            data[`${p}-hp-unit`] = data[directHpUnitKey];
                        }
                    }
                }
            }
        });
    }

    // Migration for Clan War players
    for (let i = 1; i <= 50; i++) {
        if (data[`cw-${i}-direct-dmg`] !== undefined && data[`cw-${i}-base`] === undefined) {
            data[`cw-${i}-base`] = data[`cw-${i}-direct-dmg`];
            data[`cw-${i}-base-unit`] = data[`cw-${i}-direct-dmg-unit`] || '1';
        }
        if (data[`cw-${i}-direct-hp`] !== undefined && data[`cw-${i}-hp`] === undefined) {
            data[`cw-${i}-hp`] = data[`cw-${i}-direct-hp`];
            data[`cw-${i}-hp-unit`] = data[`cw-${i}-direct-hp-unit`] || '1';
        }
    }

    Object.keys(data).forEach(id => {
        const el = document.getElementById(id);
        if (el && id !== 'modes') {
            if (el.type === 'checkbox') el.checked = data[id];
            else el.value = data[id];
        }
    });

    ['p1', 'p2'].forEach(p => {
        setRange(p, modes[p].range);
    });
    saveAndCalc();
}

function exportConfig() {
    const data = { modes: modes };
    document.querySelectorAll('.persist').forEach(el => {
        if (el.type === 'checkbox') data[el.id] = el.checked;
        else data[el.id] = el.value;
    });
    const blob = new Blob([JSON.stringify(data, null, 4)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `forge_master_config_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

function importConfig(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const data = JSON.parse(e.target.result);
            applyConfig(data);
            alert("Configuration importée !");
        } catch (err) { alert("Erreur d'import."); }
    };
    reader.readAsText(file);
}

// --- SIMULATION ENGINE ---

const SKILLS_DB = {
    'none': { name: 'Aucune', dmg: 0, hp: 0, cd: 999, dur: 0 },
    'arrows': { name: 'Arrows', dmg: 315, hp: 0, cd: 7, dur: 0 },
    'meat': { name: 'Meat', dmg: 0, hp: 157, cd: 8, dur: 10 },
    'shout': { name: 'Shout', dmg: 236, hp: 0, cd: 6, dur: 0 },
    'berserk': { name: 'Berserk', dmg: 2015, hp: 0, cd: 8, dur: 10 },
    'cannonbarrage': { name: 'CannonBarrage', dmg: 2015, hp: 0, cd: 5, dur: 0 },
    'shuriken': { name: 'Shuriken', dmg: 2015, hp: 0, cd: 4, dur: 0 },
    'buff': { name: 'Buff', dmg: 21250, hp: 169990, cd: 8, dur: 10 },
    'rainofarrows': { name: 'RainOfArrows', dmg: 212484, hp: 0, cd: 10, dur: 0 },
    'thorns': { name: 'Thorns', dmg: 43518, hp: 0, cd: 5, dur: 0 },
    'bomb': { name: 'Bomb', dmg: 944376, hp: 0, cd: 6, dur: 0 },
    'meteorite': { name: 'Meteorite', dmg: 1573959, hp: 0, cd: 9, dur: 0 },
    'morale': { name: 'Morale', dmg: 201467, hp: 1611734, cd: 8, dur: 10 },
    'lightning': { name: 'Lightning', dmg: 3399751, hp: 0, cd: 3, dur: 0 },
    'stampede': { name: 'Stampede', dmg: 3399751, hp: 0, cd: 20, dur: 0 },
    'worm': { name: 'Worm', dmg: 6799502, hp: 0, cd: 8, dur: 0 },
    'drone': { name: 'Drone', dmg: 23609384, hp: 0, cd: 8, dur: 10 },
    'highermorale': { name: 'HigherMorale', dmg: 9791283, hp: 78330269, cd: 8, dur: 8 },
    'straferun': { name: 'StrafeRun', dmg: 21758408, hp: 0, cd: 10, dur: 0 }
};

const SKILL_KEYS = Object.keys(SKILLS_DB).filter(k => k !== 'none');
const ASCENSION_MULTS = [1, 50, 2549, 127548];

function populateSkillSelects() {
    let optionsHTML = '';
    for (let key in SKILLS_DB) {
        optionsHTML += `<option value="${key}">${SKILLS_DB[key].name}</option>`;
    }
    ['p1', 'p2'].forEach(p => {
        for (let i = 1; i <= 3; i++) {
            let el = document.getElementById(`${p}-skill${i}-id`);
            if (el) el.innerHTML = optionsHTML;
        }
        // Initialize tier skills
        onTierChange(p);
    });
}
setTimeout(populateSkillSelects, 10);

let visualInterval = null;

function formatNumber(n) {
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(2) + 'K';
    return parseFloat(n.toFixed(2));
}

function getCombatEntity(prefix, globalSettings) {
    const stats = getPlayerStats(prefix);
    const combatBaseDmg = stats.baseDmg * (1 + stats.pdegat);
    const combatHpTotal = stats.hpTotal * (1 + stats.php);
    const maxHp = combatHpTotal * globalSettings.hpMult;
    const spd = 1 + stats.pvit;
    return {
        ...stats,
        baseDmg: combatBaseDmg,
        hpTotal: combatHpTotal,
        regenPerSec: combatHpTotal * stats.regen,
        hp: maxHp,
        maxHp: maxHp,
        pos: 0,
        nextAttackTime: 0,
        spellUsed: false,
        lastRegenTick: 0,
        tNorm: (stats.windup + stats.recovery) / spd + stats.fixedInt,
        tExtraDouble: stats.doubleDelay / spd
    };
}

function calcHitDamage(attacker, target, t, globalSettings) {
    if (Math.random() < target.block) return { damage: 0, isCrit: false, doubleCount: 0, isBlocked: true };
    const isSpellActive = t >= globalSettings.spellStart && t <= (globalSettings.spellStart + globalSettings.spellDur);
    const flatAtkBonus = isSpellActive ? globalSettings.spellAtk : 0;
    const d_base_combat = attacker.baseDmg + flatAtkBonus;
    const d_cc_combat = d_base_combat * (1.2 + attacker.dcc);
    let isCrit = Math.random() < attacker.ccc;
    let dmgBase = isCrit ? d_cc_combat : d_base_combat;

    let dc_chance = Math.min(1.0, attacker.dc);
    let doubleCount = (Math.random() < dc_chance) ? 1 : 0;

    let totalDmg = dmgBase * (1 + doubleCount);
    return { damage: totalDmg, isCrit: isCrit, doubleCount: doubleCount, isBlocked: false };
}

function showVisualDamage(targetEl, hit, isP1) {
    const popup = document.createElement('div');
    popup.className = 'dmg-popup';
    if (hit.isBlocked) { popup.style.color = '#94a3b8'; popup.innerText = 'BLOCKED'; }
    else {
        popup.style.color = hit.isCrit ? '#fbbf24' : '#fff';
        let txt = '';
        if (hit.doubleCount > 0) txt += (hit.doubleCount + 1) + 'x ';
        if (hit.isCrit) txt += 'CRIT! ';
        txt += Math.round(hit.damage);
        popup.innerText = txt;
    }
    const offsetX = (Math.random() - 0.5) * 30;
    popup.style.left = `calc(${targetEl.style.left} + ${offsetX}px)`;
    popup.style.bottom = '50px';
    document.getElementById('arena').appendChild(popup);
    setTimeout(() => popup.remove(), 800);
}

function triggerAttackAnim(elId) {
    const el = document.getElementById(elId);
    const animClass = elId === 'p1-sprite' ? 'attack-anim-1' : 'attack-anim-2';
    el.classList.remove(animClass);
    void el.offsetWidth;
    el.classList.add(animClass);
}

function runVisualCombat() {
    if (visualInterval) clearInterval(visualInterval);
    const g = getGlobalSettings();
    let p1 = getCombatEntity('p1', g);
    let p2 = getCombatEntity('p2', g);
    p1.pos = 0; p2.pos = g.arenaSize;
    let t = 0; const dt = 0.05;
    const p1Sprite = document.getElementById('p1-sprite');
    const p2Sprite = document.getElementById('p2-sprite');
    document.querySelectorAll('.dmg-popup').forEach(e => e.remove());

    visualInterval = setInterval(() => {
        t += dt;
        let dist = Math.abs(p2.pos - p1.pos);
        if (dist > p1.range) p1.pos += g.moveSpeed * dt;
        if (dist > p2.range) p2.pos -= g.moveSpeed * dt;
        p1.pos = Math.max(0, Math.min(p1.pos, g.arenaSize));
        p2.pos = Math.max(0, Math.min(p2.pos, g.arenaSize));
        dist = Math.abs(p2.pos - p1.pos);

        const isSpellActive = t >= g.spellStart && t <= (g.spellStart + g.spellDur);
        if (t >= g.spellStart && !p1.spellUsed) {
            p1.maxHp += g.spellHp; p1.hp += g.spellHp; p1.spellUsed = true;
            p2.maxHp += g.spellHp; p2.hp += g.spellHp; p2.spellUsed = true;
        }
        if (isSpellActive) { p1Sprite.classList.add('buffed'); p2Sprite.classList.add('buffed'); }
        else { p1Sprite.classList.remove('buffed'); p2Sprite.classList.remove('buffed'); }


        // --- REGEN LOGIC ---
        [p1, p2].forEach(entity => {
            if (entity.regenPerSec > 0 && entity.hp > 0) {
                let nextTick = entity.lastRegenTick + 1;
                if (t >= nextTick) {
                    entity.hp = Math.min(entity.maxHp, entity.hp + entity.regenPerSec);
                    entity.lastRegenTick = nextTick;
                }
            }
        });

        // --- SKILLS LOGIC ---
        [p1, p2].forEach(attacker => {
            let defender = (attacker === p1) ? p2 : p1;
            let defSprite = (attacker === p1) ? p2Sprite : p1Sprite;
            let atkSprite = (attacker === p1) ? p1Sprite : p2Sprite;

            // Remove expired buffs
            attacker.skills.forEach(skill => {
                if (skill.activeBuffEnd > 0 && t >= skill.activeBuffEnd) {
                    attacker.hp -= skill.hp;
                    attacker.maxHp -= skill.hp;
                    skill.activeBuffEnd = 0;
                }
            });

            // DoT tick processing (Drone-like: dmg each second during dur)
            attacker.skills.forEach(skill => {
                if (skill.isDot && skill.dotEnd > 0 && t < skill.dotEnd && defender.hp > 0) {
                    let nextDotTick = skill.lastDotTick + 1;
                    if (t >= nextDotTick) {
                        let tickDmg = skill.dmg / skill.dur;
                        defender.hp -= tickDmg;
                        skill.lastDotTick = nextDotTick;
                        const popup = document.createElement('div');
                        popup.className = 'dmg-popup-skill';
                        popup.innerText = `[${skill.name}] ` + formatNumber(tickDmg);
                        const offsetX = (Math.random() - 0.5) * 60;
                        popup.style.left = `calc(${defSprite.style.left} + ${offsetX}px)`;
                        popup.style.bottom = '80px';
                        document.getElementById('arena').appendChild(popup);
                        setTimeout(() => popup.remove(), 1000);
                    }
                }
            });

            // Cast skills
            attacker.skills.forEach(skill => {
                if (t >= skill.nextCastTime && attacker.hp > 0) {
                    skill.nextCastTime = t + skill.cd;

                    if (skill.isDot && skill.dmg > 0 && defender.hp > 0) {
                        // DoT skill: start ticking damage each second
                        skill.dotEnd = t + skill.dur;
                        skill.lastDotTick = t; // first tick at cast time
                        let tickDmg = skill.dmg / skill.dur;
                        defender.hp -= tickDmg; // immediate first tick
                        const popup = document.createElement('div');
                        popup.className = 'dmg-popup-skill';
                        popup.innerText = `[${skill.name}] START ` + formatNumber(tickDmg);
                        const offsetX = (Math.random() - 0.5) * 60;
                        popup.style.left = `calc(${defSprite.style.left} + ${offsetX}px)`;
                        popup.style.bottom = '80px';
                        document.getElementById('arena').appendChild(popup);
                        setTimeout(() => popup.remove(), 1000);
                    } else if (!skill.isDot && skill.dmg > 0 && defender.hp > 0) {
                        // Instant damage skill
                        defender.hp -= skill.dmg;
                        const popup = document.createElement('div');
                        popup.className = 'dmg-popup-skill';
                        popup.innerText = `[${skill.name}] ` + formatNumber(skill.dmg);
                        const offsetX = (Math.random() - 0.5) * 60;
                        popup.style.left = `calc(${defSprite.style.left} + ${offsetX}px)`;
                        popup.style.bottom = '80px';
                        document.getElementById('arena').appendChild(popup);
                        setTimeout(() => popup.remove(), 1000);
                    }

                    if (skill.hp > 0) {
                        attacker.maxHp += skill.hp;
                        attacker.hp += skill.hp;
                        skill.activeBuffEnd = t + skill.dur;
                    }
                }
            });
        });

        if (t >= p1.nextAttackTime && dist <= p1.range && p2.hp > 0) {
            const hit = calcHitDamage(p1, p2, t, g);
            p2.hp -= hit.damage; p1.hp = Math.min(p1.maxHp, p1.hp + (hit.damage * p1.ls));

            // Durée basée sur le nombre de coups réellement tirés
            const actionDuration = p1.tNorm + (hit.doubleCount * p1.tExtraDouble);

            p1.nextAttackTime = t + actionDuration;
            triggerAttackAnim('p1-sprite'); showVisualDamage(p2Sprite, hit, false);
        }
        if (t >= p2.nextAttackTime && dist <= p2.range && p1.hp > 0) {
            const hit = calcHitDamage(p2, p1, t, g);
            p1.hp -= hit.damage; p2.hp = Math.min(p2.maxHp, p2.hp + (hit.damage * p2.ls));

            const actionDuration = p2.tNorm + (hit.doubleCount * p2.tExtraDouble);

            p2.nextAttackTime = t + actionDuration;
            triggerAttackAnim('p2-sprite'); showVisualDamage(p1Sprite, hit, true);
        }

        p1Sprite.style.left = `calc(${(p1.pos / g.arenaSize) * 100}% - 20px)`;
        p2Sprite.style.left = `calc(${(p2.pos / g.arenaSize) * 100}% - 20px)`;
        const p1HpPct = Math.max(0, (p1.hp / p1.maxHp) * 100);
        const p2HpPct = Math.max(0, (p2.hp / p2.maxHp) * 100);
        document.getElementById('p1-hp-bar').style.width = p1HpPct + '%';
        document.getElementById('p2-hp-bar').style.width = p2HpPct + '%';
        document.getElementById('p1-hp-txt').innerText = Math.round(p1HpPct) + '%';
        document.getElementById('p2-hp-txt').innerText = Math.round(p2HpPct) + '%';
        document.getElementById('combat-time').innerText = t.toFixed(1) + 's';

        if (p1.hp <= 0 || p2.hp <= 0 || t > 180) {
            clearInterval(visualInterval);
            document.getElementById('combat-time').innerText = (p1.hp > 0 ? "J1 GAGNE" : "J2 GAGNE") + " (" + t.toFixed(1) + "s)";
        }
    }, dt * 1000);
}

function runMassCombat() {
    const g = getGlobalSettings();
    let wins1 = 0, wins2 = 0, totalTime = 0;
    const simulations = 1000; const dt = 0.05;
    for (let i = 0; i < simulations; i++) {
        let p1 = getCombatEntity('p1', g);
        let p2 = getCombatEntity('p2', g);
        p1.skills = p1.skills.map(s => ({ ...s }));
        p2.skills = p2.skills.map(s => ({ ...s }));
        p1.pos = 0; p2.pos = g.arenaSize;
        let t = 0;
        while (p1.hp > 0 && p2.hp > 0 && t < 180) {
            t += dt;
            let dist = Math.abs(p2.pos - p1.pos);
            if (dist > p1.range) p1.pos += g.moveSpeed * dt;
            if (dist > p2.range) p2.pos -= g.moveSpeed * dt;
            dist = Math.abs(p2.pos - p1.pos);
            if (t >= g.spellStart && !p1.spellUsed) { p1.maxHp += g.spellHp; p1.hp += g.spellHp; p1.spellUsed = true; p2.maxHp += g.spellHp; p2.hp += g.spellHp; p2.spellUsed = true; }

            // Regen
            [p1, p2].forEach(entity => {
                if (entity.regenPerSec > 0 && entity.hp > 0) {
                    let nextTick = entity.lastRegenTick + 1;
                    if (t >= nextTick) { entity.hp = Math.min(entity.maxHp, entity.hp + entity.regenPerSec); entity.lastRegenTick = nextTick; }
                }
            });

            [p1, p2].forEach(attacker => {
                let defender = (attacker === p1) ? p2 : p1;
                attacker.skills.forEach(skill => {
                    if (skill.activeBuffEnd > 0 && t >= skill.activeBuffEnd) {
                        attacker.hp -= skill.hp; attacker.maxHp -= skill.hp; skill.activeBuffEnd = 0;
                    }
                });
                // DoT ticks
                attacker.skills.forEach(skill => {
                    if (skill.isDot && skill.dotEnd > 0 && t < skill.dotEnd && defender.hp > 0) {
                        let nextDotTick = skill.lastDotTick + 1;
                        if (t >= nextDotTick) { defender.hp -= (skill.dmg / skill.dur); skill.lastDotTick = nextDotTick; }
                    }
                });
                // Cast
                attacker.skills.forEach(skill => {
                    if (t >= skill.nextCastTime && attacker.hp > 0) {
                        skill.nextCastTime = t + skill.cd;
                        if (skill.isDot && skill.dmg > 0 && defender.hp > 0) {
                            skill.dotEnd = t + skill.dur; skill.lastDotTick = t; defender.hp -= (skill.dmg / skill.dur);
                        } else if (!skill.isDot && skill.dmg > 0 && defender.hp > 0) {
                            defender.hp -= skill.dmg;
                        }
                        if (skill.hp > 0) { attacker.maxHp += skill.hp; attacker.hp += skill.hp; skill.activeBuffEnd = t + skill.dur; }
                    }
                });
            });

            if (t >= p1.nextAttackTime && dist <= p1.range) {
                const hit = calcHitDamage(p1, p2, t, g);
                p2.hp -= hit.damage;
                p1.hp = Math.min(p1.maxHp, p1.hp + (hit.damage * p1.ls));
                p1.nextAttackTime = t + (p1.tNorm + hit.doubleCount * p1.tExtraDouble);
            }
            if (p2.hp > 0 && t >= p2.nextAttackTime && dist <= p2.range) {
                const hit = calcHitDamage(p2, p1, t, g);
                p1.hp -= hit.damage;
                p2.hp = Math.min(p2.maxHp, p2.hp + (hit.damage * p2.ls));
                p2.nextAttackTime = t + (p2.tNorm + hit.doubleCount * p2.tExtraDouble);
            }
        }
        if (p1.hp > 0 && p2.hp <= 0) wins1++; else wins2++;
        totalTime += t;
    }
    document.getElementById('mass-results').classList.remove('hidden');
    document.getElementById('res-win-1').innerText = (wins1 / simulations * 100).toFixed(1) + '%';
    document.getElementById('res-win-2').innerText = (wins2 / simulations * 100).toFixed(1) + '%';
    document.getElementById('res-time').innerText = (totalTime / simulations).toFixed(1) + 's';
}

window.onload = loadSaved;
// --- BENCHMARK MODULE ---
let benchRunning = false;
let benchBest = null;

function getRollValues(powerMult, rangeType) {
    return {
        ccc: getNum('g-roll-ccc') * powerMult,
        dcc: getNum('g-roll-dcc') * powerMult,
        block: getNum('g-roll-block') * powerMult,
        ls: getNum('g-roll-ls') * powerMult,
        dc: getNum('g-roll-dc') * powerMult,
        pvit: getNum('g-roll-pvit') * powerMult,
        php: getNum('g-roll-php') * powerMult,
        pdegat: (rangeType === 'cac' ? getNum('g-roll-pdegat-cac') : getNum('g-roll-pdegat-dist')) * powerMult,
        sdmg: getNum('g-roll-sdmg') * powerMult,
        scdr: getNum('g-roll-scdr') * powerMult,
        regen: getNum('g-roll-regen') * powerMult
    };
}

let benchStatsOrder = ['pvit', 'dc', 'dcc', 'ccc', 'block', 'ls', 'pdegat', 'php', 'sdmg', 'scdr', 'regen'];
let benchNames = { pvit: 'Vit', dc: 'Dbl', dcc: 'DCC', ccc: 'CC', block: 'Blc', ls: 'VdV', pdegat: 'Dgt', php: 'PV', sdmg: 'SDmg', scdr: 'SCD', regen: 'Reg' };


function toggleBenchmark() {
    benchRunning = !benchRunning;
    const btn = document.getElementById('bench-btn');
    const text = document.getElementById('bench-btn-text');
    const icon = document.getElementById('bench-btn-icon');

    if (benchRunning) {
        btn.classList.replace('bg-indigo-600', 'bg-red-600');
        btn.classList.replace('hover:bg-indigo-500', 'hover:bg-red-500');
        text.innerText = "Arrêter le Benchmark";
        icon.classList.add('bg-white');
        runBenchmarkLoop();
    } else {
        btn.classList.replace('bg-red-600', 'bg-indigo-600');
        btn.classList.replace('hover:bg-red-500', 'hover:bg-indigo-500');
        text.innerText = "Lancer le Benchmark";
        icon.classList.remove('animate-pulse');
    }
}

let topBuilds = []; // Stocke les 5 meilleurs builds {rolls, winRate}
let benchCache = new Map(); // Mémoire : "rolls-string" -> {winRate, sims}

async function runBenchmarkLoop() {
    let testedCount = 0;
    let cycleCount = 0;
    const DEEP_CLEAN_INTERVAL = 2000;
    benchCache.clear();
    topBuilds = []; // Reset Top 5

    let p1Tier = parseInt(document.getElementById('p1-tier')?.value || '6');
    let tierSkills = SKILL_TIERS[p1Tier] || SKILL_TIERS[6];
    let currentBuild = { rolls: [0, 5, 7, 7, 0, 2, 3, 0, 0, 0, 0], skills: [...tierSkills] };

    const statusEl = document.getElementById('bench-status');
    const progressEl = document.getElementById('bench-cycle-progress');

    while (benchRunning) {
        testedCount++;
        cycleCount++;
        document.getElementById('bench-count').innerText = `Builds testés : ${testedCount}`;

        let isDeepPhase = (topBuilds.length > 0 && cycleCount >= DEEP_CLEAN_INTERVAL);
        let simsCount = isDeepPhase ? 2000 : 500;

        let progress = (cycleCount / DEEP_CLEAN_INTERVAL) * 100;
        progressEl.style.width = Math.min(100, progress) + '%';
        progressEl.style.backgroundColor = isDeepPhase ? '#fbbf24' : '#6366f1';

        if (isDeepPhase) {
            let targetIdx = (cycleCount - DEEP_CLEAN_INTERVAL) % topBuilds.length;
            let targetBuild = topBuilds[targetIdx];
            statusEl.innerText = `💎 POLISSAGE TOP ${targetIdx + 1} (${cycleCount - DEEP_CLEAN_INTERVAL + 1}/500)...`;
            statusEl.style.color = "#fbbf24";
            currentBuild = mutateRolls(targetBuild, 1);
        } else {
            statusEl.innerText = `🔍 EXPLORATION GLOBALE (${cycleCount}/${DEEP_CLEAN_INTERVAL})...`;
            statusEl.style.color = "#94a3b8";
            if (topBuilds.length > 0 && Math.random() < 0.7) {
                let base = topBuilds[Math.floor(Math.random() * topBuilds.length)];
                currentBuild = mutateRolls(base, 2);
            } else {
                currentBuild = generateRandomBuild(24);
            }
        }

        let cacheKey = currentBuild.rolls.join(',') + '|' + currentBuild.skills.join(',');
        let winRate;
        let cached = benchCache.get(cacheKey);

        if (cached && cached.sims >= simsCount) {
            winRate = cached.winRate;
        } else {
            winRate = runBenchSims('p1', currentBuild, simsCount);
            benchCache.set(cacheKey, { winRate: winRate, sims: simsCount });
        }

        updateBenchStatsUI('bench-current-stats', currentBuild, winRate, 'bench-current-win');
        updateTopBuilds(currentBuild, winRate);

        if (cycleCount >= DEEP_CLEAN_INTERVAL + 500) { cycleCount = 0; }
        await new Promise(r => setTimeout(r, 10));
    }

    statusEl.innerText = "Benchmark arrêté.";
}



function getMaxRolls(idx) {
    if (idx === 4 && !getUseBlock()) return 0;
    if (idx === 10 && !getUseRegen()) return 0;
    if ((idx === 8 || idx === 9) && !getUseSkills()) return 0;
    return (idx === 1) ? 5 : 12;
}

function generateRandomBuild(totalPoints, arch) {
    const numStats = 11;
    const rolls = new Array(numStats).fill(0);
    
    let enabledIndices = [];
    for (let i = 0; i < numStats; i++) {
        if (getMaxRolls(i) > 0) enabledIndices.push(i);
    }

    // Pour garantir des builds performants mais 100% aléatoires,
    // on choisit 3 à 4 stats "focus" au hasard pour spécialiser le build.
    let focusStats = [];
    let numFocus = Math.min(enabledIndices.length, 3 + Math.floor(Math.random() * 2));
    while(focusStats.length < numFocus) {
        let idx = enabledIndices[Math.floor(Math.random() * enabledIndices.length)];
        if (!focusStats.includes(idx)) focusStats.push(idx);
    }

    let remaining = totalPoints;
    let attempts = 0;
    while (remaining > 0 && attempts < 1000) {
        attempts++;
        let idx;
        if (Math.random() < 0.85 && focusStats.length > 0) {
            idx = focusStats[Math.floor(Math.random() * focusStats.length)];
        } else if (enabledIndices.length > 0) {
            idx = enabledIndices[Math.floor(Math.random() * enabledIndices.length)];
        } else {
            break;
        }

        let max = getMaxRolls(idx);
        // Logique de base : DCC inutile sans CC
        if (idx === 2 && rolls[3] === 0 && getMaxRolls(3) > 0) {
            idx = 3; // On met dans le CC à la place
        }

        if (rolls[idx] < max) {
            rolls[idx]++;
            remaining--;
        }
    }

    let p1Tier = parseInt(document.getElementById('p1-tier')?.value || '6');
    let tierSkills = SKILL_TIERS[p1Tier] || SKILL_TIERS[6];

    return { rolls: rolls, skills: [...tierSkills] };
}



function mutateRolls(build, intensity = 1) {
    let newRolls = [...build.rolls];
    let newSkills = [...build.skills];
    const numStats = 11;

    for (let i = 0; i < intensity; i++) {
        let fromCandidates = newRolls.map((v, idx) => (v > 0 && idx < numStats) ? idx : -1).filter(idx => idx !== -1);
        if (fromCandidates.length > 0) {
            let from = fromCandidates[Math.floor(Math.random() * fromCandidates.length)];
            newRolls[from]--;
        }

        let toCandidates = newRolls.map((v, idx) => {
            if (idx >= numStats) return -1;
            let max = getMaxRolls(idx);
            return v < max ? idx : -1;
        }).filter(idx => idx !== -1);

        if (toCandidates.length > 0) {
            let weights = toCandidates.map(idx => 1 + newRolls[idx]);
            let totalWeight = weights.reduce((a, b) => a + b, 0);
            let random = Math.random() * totalWeight;
            let sum = 0;
            let to = toCandidates[0];
            for (let j = 0; j < toCandidates.length; j++) {
                sum += weights[j];
                if (random <= sum) { to = toCandidates[j]; break; }
            }
            newRolls[to]++;
        }
    }

    if (newRolls[2] > 0 && newRolls[3] === 0 && getMaxRolls(3) > 0) { newRolls[3] = 1; newRolls[2]--; }

    return { rolls: newRolls, skills: newSkills };
}


function buildEntityFromRolls(prefix, build, rangeType, powerScale) {
    const g = getGlobalSettings();
    const baseStats = getPlayerStats(prefix);
    const rollVals = getRollValues(powerScale, rangeType);

    const entity = { ...baseStats };
    benchStatsOrder.forEach((key, i) => {
        entity[key] = (build.rolls[i] * rollVals[key]) / 100;
    });

    const rawBase = getNum(prefix + '-base');
    const rawHpBase = getNum(prefix + '-hp');
    entity.baseDmg = rawBase * (1 + entity.pdegat);
    entity.hpTotal = rawHpBase * (1 + entity.php);
    entity.regenPerSec = getUseRegen() ? (entity.hpTotal * entity.regen) : 0;

    entity.range = (rangeType === 'cac') ? g.rangeCac : g.rangeDist;
    entity.windup = (rangeType === 'cac') ? g.cacWindup : g.distWindup;
    entity.recovery = (rangeType === 'cac') ? g.cacRecovery : g.distRecovery;
    entity.fixedInt = (rangeType === 'cac') ? g.cacFixed : g.distFixed;
    entity.doubleDelay = (rangeType === 'cac') ? g.cacDouble : g.distDouble;

    if (getUseSkills()) {
        entity.skills = build.skills.map(sId => {
            let b = SKILLS_DB[sId];
            if (!b) return null;
            let isDot = b.dur > 0 && b.dmg > 0;
            return {
                id: sId, name: b.name, cd: b.cd * (1 - entity.scdr), dur: b.dur,
                dmg: b.dmg * entity.ascMult * (1 + entity.sdmg), hp: b.hp * entity.ascMult,
                nextCastTime: 3, activeBuffEnd: 0, isDot: isDot, dotEnd: 0, lastDotTick: 0
            };
        }).filter(s => s !== null);
    } else {
        entity.skills = [];
    }

    return entity;
}

function simulateCombatBatch(entity1, entity2, sims) {
    const g = getGlobalSettings();
    let wins = 0;
    const dt = 0.05;

    for (let i = 0; i < sims; i++) {
        let c1 = { ...entity1, hp: entity1.hpTotal * g.hpMult, maxHp: entity1.hpTotal * g.hpMult, pos: 0, nextAttackTime: 0, spellUsed: false, lastRegenTick: 0 };
        let c2 = { ...entity2, hp: entity2.hpTotal * g.hpMult, maxHp: entity2.hpTotal * g.hpMult, pos: g.arenaSize, nextAttackTime: 0, spellUsed: false, lastRegenTick: 0 };

        if (c1.skills) c1.skills = c1.skills.map(s => ({ ...s, nextCastTime: 3, activeBuffEnd: 0, dotEnd: 0, lastDotTick: 0 }));
        if (c2.skills) c2.skills = c2.skills.map(s => ({ ...s, nextCastTime: 3, activeBuffEnd: 0, dotEnd: 0, lastDotTick: 0 }));

        const spd1 = 1 + c1.pvit;
        c1.tNorm = (c1.windup + c1.recovery) / spd1 + c1.fixedInt;
        c1.tExtraDouble = c1.doubleDelay / spd1;

        const spd2 = 1 + c2.pvit;
        c2.tNorm = (c2.windup + c2.recovery) / spd2 + c2.fixedInt;
        c2.tExtraDouble = c2.doubleDelay / spd2;

        let t = 0;
        while (c1.hp > 0 && c2.hp > 0 && t < 180) {
            t += dt;
            let dist = Math.abs(c2.pos - c1.pos);
            if (dist > c1.range) c1.pos += g.moveSpeed * dt;
            if (dist > c2.range) c2.pos -= g.moveSpeed * dt;
            dist = Math.abs(c2.pos - c1.pos);

            if (t >= g.spellStart && !c1.spellUsed) {
                c1.hp += g.spellHp; c1.maxHp += g.spellHp; c1.spellUsed = true;
                c2.hp += g.spellHp; c2.maxHp += g.spellHp; c2.spellUsed = true;
            }

            [c1, c2].forEach(ent => {
                if (ent.regenPerSec > 0 && ent.hp > 0) {
                    let nt = ent.lastRegenTick + 1;
                    if (t >= nt) { ent.hp = Math.min(ent.maxHp, ent.hp + ent.regenPerSec); ent.lastRegenTick = nt; }
                }
            });

            [c1, c2].forEach(atk => {
                let def = (atk === c1) ? c2 : c1;
                if (atk.skills) {
                    atk.skills.forEach(s => {
                        if (s.activeBuffEnd > 0 && t >= s.activeBuffEnd) { atk.hp -= s.hp; atk.maxHp -= s.hp; s.activeBuffEnd = 0; }
                        if (s.isDot && s.dotEnd > 0 && t < s.dotEnd && def.hp > 0) {
                            let ndt = s.lastDotTick + 1;
                            if (t >= ndt) { def.hp -= (s.dmg / s.dur); s.lastDotTick = ndt; }
                        }
                        if (t >= s.nextCastTime && atk.hp > 0) {
                            s.nextCastTime = t + s.cd;
                            if (s.isDot && s.dmg > 0 && def.hp > 0) { s.dotEnd = t + s.dur; s.lastDotTick = t; def.hp -= (s.dmg / s.dur); }
                            else if (!s.isDot && s.dmg > 0 && def.hp > 0) { def.hp -= s.dmg; }
                            if (s.hp > 0) { atk.maxHp += s.hp; atk.hp += s.hp; s.activeBuffEnd = t + s.dur; }
                        }
                    });
                }
            });

            if (t >= c1.nextAttackTime && dist <= c1.range) {
                const h = calcHitDamageBench(c1, c2, t, g);
                c2.hp -= h.damage; c1.hp = Math.min(c1.maxHp, c1.hp + (h.damage * c1.ls));
                c1.nextAttackTime = t + (c1.tNorm + h.doubleCount * c1.tExtraDouble);
            }
            if (c2.hp > 0 && t >= c2.nextAttackTime && dist <= c2.range) {
                const h = calcHitDamageBench(c2, c1, t, g);
                c1.hp -= h.damage; c2.hp = Math.min(c2.maxHp, c2.hp + (h.damage * c2.ls));
                c2.nextAttackTime = t + (c2.tNorm + h.doubleCount * c2.tExtraDouble);
            }
        }
        if (c1.hp > 0) wins++;
    }
    return (wins / sims) * 100;
}

function runBenchSims(prefix, build, count) {
    const g = getGlobalSettings();
    const opponent = getCombatEntity('p2', g);
    if (opponent.skills) opponent.skills = opponent.skills.map(s => ({ ...s, nextCastTime: s.cd, activeBuffEnd: 0, dotEnd: 0, lastDotTick: 0 }));

    const powerMult = getNum('bench-roll-power') / 100;
    const p1 = buildEntityFromRolls('p1', build, modes.p1.range, powerMult);

    return simulateCombatBatch(p1, opponent, count);
}

function calcHitDamageBench(attacker, target, t, g) {
    if (Math.random() < target.block) return { damage: 0, doubleCount: 0 };
    const isSpell = t >= g.spellStart && t <= (g.spellStart + g.spellDur);
    const d_base = attacker.baseDmg + (isSpell ? g.spellAtk : 0);
    const d_cc = d_base * (1.2 + attacker.dcc);
    let dc_chance = Math.min(1.0, attacker.dc);
    let doubleCount = (Math.random() < dc_chance) ? 1 : 0;
    let dmg = (Math.random() < attacker.ccc ? d_cc : d_base) * (1 + doubleCount);
    return { damage: dmg, doubleCount: doubleCount };
}


function updateBenchStatsUI(containerId, build, winRate, winTextId) {
    const container = document.getElementById(containerId);
    container.innerHTML = '';

    const useSkills = getUseSkills();
    const useRegen = getUseRegen();
    const useBlock = getUseBlock();

    // Stats UI
    benchStatsOrder.forEach((key, i) => {
        if (key === 'block' && !useBlock) return;
        if (key === 'regen' && !useRegen) return;
        if ((key === 'sdmg' || key === 'scdr') && !useSkills) return;

        const div = document.createElement('div');
        div.className = 'flex flex-col items-center p-1 bg-slate-800/50 rounded-lg border border-slate-700/50';
        div.innerHTML = `<span class="text-[8px] text-slate-500 font-bold uppercase">${benchNames[key]}</span>
                                 <span class="text-xs font-mono font-black ${build.rolls[i] > 0 ? 'text-indigo-400' : 'text-slate-700'}">${build.rolls[i]}</span>`;
        container.appendChild(div);
    });

    // Skills UI
    if (useSkills) {
        const skillsDiv = document.createElement('div');
        skillsDiv.className = 'col-span-4 flex justify-around mt-1 pt-1 border-t border-slate-700/50 text-[9px] font-black text-purple-400 uppercase tracking-widest';
        skillsDiv.innerHTML = build.skills.map(s => SKILLS_DB[s]?.name.substring(0, 6) || 'Auc').join(' | ');
        container.appendChild(skillsDiv);
    }

    document.getElementById(winTextId).innerText = winRate.toFixed(1) + '%';
    document.getElementById(winTextId + '-bar').style.width = winRate + '%';
}

function updateTopBuilds(build, winRate) {
    topBuilds.push({ rolls: [...build.rolls], skills: [...build.skills], winRate: winRate });
    topBuilds.sort((a, b) => b.winRate - a.winRate);
    let unique = [];
    let seen = new Set();
    for (let b of topBuilds) {
        let key = b.rolls.join(',') + '|' + b.skills.join(',');
        if (!seen.has(key)) { unique.push(b); seen.add(key); }
        if (unique.length >= 5) break;
    }
    topBuilds = unique;

    if (topBuilds.length > 0) {
        const best = topBuilds[0];
        benchBest = best;
        updateBenchStatsUI('bench-best-stats', best, best.winRate, 'bench-best-win');
        document.getElementById('apply-bench-btn').classList.remove('hidden');

        const hofEl = document.getElementById('bench-hof');
        hofEl.innerHTML = topBuilds.map((b, i) => `
                    <div class="p-2 rounded-xl bg-slate-900/50 border border-slate-800 text-[10px]">
                        <div class="flex justify-between font-black mb-1">
                            <span class="text-slate-500">#${i + 1}</span>
                            <span class="text-indigo-400">${b.winRate.toFixed(1)}%</span>
                        </div>
                        <div class="text-[8px] text-slate-600 truncate mb-1">${b.rolls.join('·')}</div>
                        <div class="text-[8px] text-purple-400 truncate">${b.skills.map(s => SKILLS_DB[s]?.name.substring(0, 4)).join('·')}</div>
                    </div>
                `).join('');
    }
}

function applyBestBuild() {
    if (!benchBest) return;
    const powerMult = getNum('bench-roll-power') / 100;
    const rollVals = getRollValues(powerMult, modes.p1.range);
    benchStatsOrder.forEach((key, i) => {
        const input = document.getElementById('p1-' + key);
        if (input) input.value = (benchBest.rolls[i] * rollVals[key]).toFixed(2);
    });
    for (let i = 0; i < 3; i++) {
        let sel = document.getElementById(`p1-skill${i + 1}-id`);
        if (sel) sel.value = benchBest.skills[i];
    }
    saveAndCalc();
    alert("Meilleur build (stats + compétences) appliqué !");
}

// --- POLYVALENT BENCHMARK MODULE ---
let polyRunning = false;
let polyGauntlet = { cac: [], dist: [] };
let polyBestCac = null;
let polyBestDist = null;

let gauntletRunning = false;

function toggleGauntletGeneration() {
    gauntletRunning = !gauntletRunning;
    const btn = document.getElementById('gauntlet-btn');
    const text = document.getElementById('gauntlet-btn-text');
    const icon = document.getElementById('gauntlet-btn-icon');

    if (gauntletRunning) {
        // Reset à zéro à chaque démarrage
        polyGauntlet = { cac: [], dist: [] };
        updateGauntletUI();
        document.getElementById('poly-gauntlet-cac-status').innerText = "0/5 Trouvés (0% max)";
        document.getElementById('poly-gauntlet-dist-status').innerText = "0/5 Trouvés (0% max)";
        
        btn.classList.replace('bg-slate-700', 'bg-red-600');
        btn.classList.replace('hover:bg-slate-600', 'hover:bg-red-500');
        text.innerText = "Arrêter Recherche Gauntlet";
        icon.classList.add('animate-pulse');
        runGauntletLoop();
    } else {
        btn.classList.replace('bg-red-600', 'bg-slate-700');
        btn.classList.replace('hover:bg-red-500', 'hover:bg-slate-600');
        text.innerText = "Démarrer Recherche Gauntlet";
        icon.classList.remove('animate-pulse');
    }
}

async function runGauntletLoop() {
    const statusEl = document.getElementById('poly-status');
    statusEl.innerText = "🌀 Génération du Gauntlet en cours (Recherche infinie)...";
    statusEl.style.color = "#3b82f6";

    if (!polyGauntlet.cac) polyGauntlet.cac = [];
    if (!polyGauntlet.dist) polyGauntlet.dist = [];
    updateGauntletUI();

    const archetypes = ['cac', 'dist'];
    let currentArchIdx = 0;

    while (gauntletRunning) {
        const g = getGlobalSettings();
        const p2Opponent = getCombatEntity('p1', g);
        if (p2Opponent.skills) p2Opponent.skills = p2Opponent.skills.map(s => ({ ...s, nextCastTime: s.cd, activeBuffEnd: 0, dotEnd: 0, lastDotTick: 0 }));

        let arch = archetypes[currentArchIdx];
        currentArchIdx = (currentArchIdx + 1) % archetypes.length;

        const list = (arch === 'cac') ? polyGauntlet.cac : polyGauntlet.dist;
        const statusListEl = document.getElementById(`poly-gauntlet-${arch}-status`);

        let bestCandidate = null;
        let bestWinRate = -1;

        // Test d'un petit batch pour l'itération
        let jetPond = getNum('poly-jet-gauntlet') / 100;
        for (let i = 0; i < 20; i++) {
            let candidate;
            if (list.length > 0 && Math.random() < 0.6) {
                candidate = mutateRolls(list[Math.floor(Math.random() * list.length)].build, 2);
            } else {
                candidate = generateRandomBuild(24, arch);
            }

            const p1Entity = buildEntityFromRolls('p1', candidate, arch, jetPond);
            let winRate = simulateCombatBatch(p1Entity, p2Opponent, 100);

            if (winRate > bestWinRate) {
                bestCandidate = candidate;
                bestWinRate = winRate;
            }
        }

        if (bestCandidate) {
            let isDifferent = true;
            let mostSimilarIdx = -1;
            let minDiff = 999;

            for (let i = 0; i < list.length; i++) {
                let existing = list[i].build;
                let diff = 0;
                for (let j = 0; j < bestCandidate.rolls.length; j++) {
                    diff += Math.abs(bestCandidate.rolls[j] - existing.rolls[j]);
                }
                if (diff < minDiff) {
                    minDiff = diff;
                    mostSimilarIdx = i;
                }
            }

            if (minDiff < 14) isDifferent = false;

            if (isDifferent) {
                if (list.length < 5) {
                    list.push({ build: bestCandidate, winRate: bestWinRate });
                } else if (bestWinRate > list[list.length - 1].winRate) {
                    list[list.length - 1] = { build: bestCandidate, winRate: bestWinRate };
                }
            } else if (mostSimilarIdx !== -1) {
                if (list.length < 5 && minDiff > 0) {
                    // Si on a de la place, on accepte le build même s'il est similaire (pour boucher les trous)
                    list.push({ build: bestCandidate, winRate: bestWinRate });
                } else if (bestWinRate > list[mostSimilarIdx].winRate) {
                    // Liste pleine : on écrase le build similaire s'il est meilleur
                    list[mostSimilarIdx] = { build: bestCandidate, winRate: bestWinRate };
                }
            }
            list.sort((a,b) => b.winRate - a.winRate);

            let maxWr = list.length > 0 ? list[0].winRate.toFixed(0) : 0;
            statusListEl.innerText = `${list.length}/5 Trouvés (${maxWr}% max)`;
            updateGauntletUI();
        }

        await new Promise(r => setTimeout(r, 5));
    }

    if (polyGauntlet.cac.length >= 5 && polyGauntlet.dist.length >= 5) {
        statusEl.innerText = "✅ Recherche Gauntlet arrêtée. Vous pouvez lancer le Poly-Bench.";
        statusEl.style.color = "#10b981";
    } else {
        statusEl.innerText = "⏸️ Recherche Gauntlet en pause (incomplet).";
        statusEl.style.color = "#f59e0b";
    }
}

function updateGauntletUI() {
    ['cac', 'dist'].forEach(arch => {
        const list = polyGauntlet[arch];
        const container = document.getElementById(`poly-gauntlet-${arch}-list`);
        container.innerHTML = '';
        const useSkills = getUseSkills();
        for (let i = 0; i < 5; i++) {
            const card = document.createElement('div');
            card.className = `p-2 rounded-xl border flex flex-col justify-between transition-all duration-300 ${i < list.length ? (arch === 'cac' ? 'bg-indigo-900/30 border-indigo-500/30' : 'bg-fuchsia-900/30 border-fuchsia-500/30') : 'bg-slate-800 border-slate-700/50 opacity-50'}`;

            if (i < list.length) {
                let item = list[i];
                let skillsHTML = useSkills ? `<div class="text-[7px] text-white/70 truncate flex gap-1">${item.build.skills.map(s => '<span class="bg-slate-800 px-1 rounded">' + (SKILLS_DB[s]?.name.substring(0, 4) || 'Auc') + '</span>').join('')}</div>` : '';
                card.innerHTML = `
                            <div class="flex justify-between font-black mb-1">
                                <span class="text-[9px] text-slate-400">#${i + 1}</span>
                                <span class="text-[10px] ${arch === 'cac' ? 'text-indigo-400' : 'text-fuchsia-400'}">${item.winRate.toFixed(1)}%</span>
                            </div>
                            <div class="text-[8px] text-slate-500 truncate mb-1 tracking-widest">${item.build.rolls.join('·')}</div>
                            ${skillsHTML}
                        `;
            } else {
                card.innerHTML = `<div class="text-[10px] text-slate-600 font-bold italic text-center py-2">Recherche...</div>`;
            }
            container.appendChild(card);
        }
    });
}

function togglePolyBenchmark() {
    if (polyGauntlet.cac.length < 5 || polyGauntlet.dist.length < 5) {
        alert("Veuillez d'abord générer le Gauntlet complet (5 CAC + 5 DIST).");
        return;
    }

    polyRunning = !polyRunning;
    const btn = document.getElementById('poly-btn');
    const text = document.getElementById('poly-btn-text');
    const icon = document.getElementById('poly-btn-icon');

    if (polyRunning) {
        // Reset à zéro à chaque démarrage
        polyBestCac = null;
        polyBestDist = null;
        updatePolyBestUI('cac', null);
        updatePolyBestUI('dist', null);
        document.getElementById('poly-count').innerText = "0 builds analysés";
        document.getElementById('poly-last-found').innerText = "Dernière trouvaille: aucune";
        
        btn.classList.replace('bg-emerald-600', 'bg-red-600');
        btn.classList.replace('hover:bg-emerald-500', 'hover:bg-red-500');
        text.innerText = "Arrêter Poly-Bench";
        icon.classList.add('animate-pulse');
        runPolyBenchmarkLoop();
    } else {
        btn.classList.replace('bg-red-600', 'bg-emerald-600');
        btn.classList.replace('hover:bg-red-500', 'hover:bg-emerald-500');
        text.innerText = "Lancer Poly-Bench";
        icon.classList.remove('animate-pulse');
    }
}

async function runPolyBenchmarkLoop() {
    let testedCount = 0;
    const statusEl = document.getElementById('poly-status');
    const progressEl = document.getElementById('poly-progress-bar');

    // On alterne entre chercher le meilleur CAC et le meilleur DIST contre le Gauntlet global
    const goalTypes = ['cac', 'dist'];
    let currentGoalIdx = 0;

    while (polyRunning) {
        testedCount++;
        document.getElementById('poly-count').innerText = `${testedCount} builds analysés`;

        let goalType = goalTypes[currentGoalIdx];
        currentGoalIdx = (currentGoalIdx + 1) % goalTypes.length;

        statusEl.innerText = `Analyse de Robustesse [${goalType.toUpperCase()}]...`;

        // Générer un candidat (soit random, soit mutation du meilleur actuel)
        let bestSoFar = (goalType === 'cac') ? polyBestCac : polyBestDist;
        let candidate;
        if (bestSoFar && Math.random() < 0.7) {
            candidate = mutateRolls(bestSoFar, 2);
        } else {
            candidate = generateRandomBuild(24);
        }

        // Test contre TOUS les builds du Gauntlet (10 simulations au total)
        const powerScale = getNum('poly-power-scale') / 100;
        let jetPondCandidat = getNum('poly-jet-candidat') / 100;
        let jetPondGauntlet = getNum('poly-jet-gauntlet') / 100;

        let winRates = [];
        // Contre les 5 CAC
        for (let gObj of polyGauntlet.cac) {
            winRates.push(runOneOnOneSim(candidate, gObj.build, goalType, 'cac', powerScale, jetPondCandidat, jetPondGauntlet));
        }
        // Contre les 5 DIST
        for (let gObj of polyGauntlet.dist) {
            winRates.push(runOneOnOneSim(candidate, gObj.build, goalType, 'dist', powerScale, jetPondCandidat, jetPondGauntlet));
        }

        let avgWinRate = winRates.reduce((a, b) => a + b, 0) / 10;
        let minWinRate = Math.min(...winRates);
        let maxWinRate = Math.max(...winRates);
        let score = (avgWinRate * 0.5) + (minWinRate * 0.3) + (maxWinRate * 0.2);

        // Update UI et Best
        let foundNew = false;
        if (goalType === 'cac') {
            if (!polyBestCac || score > polyBestCac.score) {
                polyBestCac = { ...candidate, score: score, avgWinRate, minWinRate, maxWinRate };
                updatePolyBestUI('cac', polyBestCac);
                foundNew = true;
            }
        } else {
            if (!polyBestDist || score > polyBestDist.score) {
                polyBestDist = { ...candidate, score: score, avgWinRate, minWinRate, maxWinRate };
                updatePolyBestUI('dist', polyBestDist);
                foundNew = true;
            }
        }

        if (foundNew) {
            document.getElementById('poly-last-found').innerText = `Dernière trouvaille: à l'instant (Cycle ${testedCount})`;
            document.getElementById('poly-last-found').classList.add('text-green-400');
            setTimeout(() => document.getElementById('poly-last-found').classList.remove('text-green-400'), 1000);
        }

        progressEl.style.width = ((testedCount % 100) / 100 * 100) + '%';
        await new Promise(r => setTimeout(r, 5));
    }

    statusEl.innerText = "Benchmark Polyvalent terminé.";
}

function runOneOnOneSim(candidate, opponentBuild, candidateRange, opponentRange, powerScale, jetCandidat, jetGauntlet) {
    const p1 = buildEntityFromRolls('p1', candidate, candidateRange, jetCandidat);
    // On utilise les stats de base de P1 pour l'adversaire également (égalité parfaite des chances)
    const p2 = buildEntityFromRolls('p1', opponentBuild, opponentRange, jetGauntlet * powerScale);
    return simulateCombatBatch(p1, p2, 100);
}

function updatePolyBestUI(type, best) {
    const scoreEl = document.getElementById(`poly-best-score-${type}`);
    const minEl = document.getElementById(`poly-best-min-${type}`);
    const avgEl = document.getElementById(`poly-best-avg-${type}`);
    const maxEl = document.getElementById(`poly-best-max-${type}`);
    const container = document.getElementById(`poly-best-stats-${type}`);
    const applyBtn = document.getElementById(`apply-poly-${type}`);

    if (!best) {
        scoreEl.innerText = "0.0";
        minEl.innerText = "0%";
        avgEl.innerText = "0%";
        maxEl.innerText = "0%";
        container.innerHTML = '<div class="text-center py-4 col-span-4 text-slate-600 text-[10px] uppercase font-black tracking-widest">En attente...</div>';
        applyBtn.classList.add('hidden');
        return;
    }

    scoreEl.innerText = best.score.toFixed(1);
    minEl.innerText = best.minWinRate.toFixed(1) + '%';
    avgEl.innerText = best.avgWinRate.toFixed(1) + '%';
    maxEl.innerText = best.maxWinRate.toFixed(1) + '%';

    container.innerHTML = '';
    
    const useSkills = getUseSkills();
    const useRegen = getUseRegen();
    const useBlock = getUseBlock();

    benchStatsOrder.forEach((key, i) => {
        if (key === 'block' && !useBlock) return;
        if (key === 'regen' && !useRegen) return;
        if ((key === 'sdmg' || key === 'scdr') && !useSkills) return;

        const div = document.createElement('div');
        div.className = `flex flex-col items-center p-1 bg-slate-800/50 rounded-lg border border-slate-700/50`;
        div.innerHTML = `<span class="text-[7px] text-slate-500 font-bold uppercase">${benchNames[key]}</span>
                                 <span class="text-[10px] font-mono font-black ${best.rolls[i] > 0 ? (type === 'cac' ? 'text-blue-400' : 'text-red-400') : 'text-slate-700'}">${best.rolls[i]}</span>`;
        container.appendChild(div);
    });
    applyBtn.classList.remove('hidden');
}

function applyPolyBuild(type) {
    const best = (type === 'cac') ? polyBestCac : polyBestDist;
    if (!best) return;
    // Forcer le mode de combat
    setRange('p1', type);
    // Appliquer les stats avec la puissance choisie
    const jetCandidat = getNum('poly-jet-candidat') / 100;
    const rollVals = getRollValues(jetCandidat, type);
    benchStatsOrder.forEach((key, i) => {
        const input = document.getElementById('p1-' + key);
        if (input) input.value = (best.rolls[i] * rollVals[key]).toFixed(2);
    });
    // Appliquer les compétences
    for (let i = 0; i < 3; i++) {
        let sel = document.getElementById(`p1-skill${i + 1}-id`);
        if (sel) sel.value = best.skills[i];
    }
    saveAndCalc();
    alert(`Meilleur build Polyvalent [${type.toUpperCase()}] appliqué !`);
}

// --- CLAN WAR MODULE ---
function renderClanWarUI() {
    const container = document.getElementById('clan-war-configurators');
    if (!container) return;
    let html = '';
    let tierOptions = '';
    for(let i=1; i<=6; i++) {
        tierOptions += `<option value="${i}" ${i===6?'selected':''}>Tier ${i}</option>`;
    }

    for (let i = 1; i <= 50; i++) {
        html += `
        <div class="p-3 bg-slate-900/80 border border-slate-700/50 rounded-xl">
            <div class="flex justify-between items-center mb-2">
                <input type="text" id="cw-${i}-name" placeholder="Joueur ${i} (Laissez vide pour ignorer)" class="w-full bg-slate-800 text-white text-xs font-bold p-2 rounded border border-slate-600 focus:border-yellow-500 outline-none persist" oninput="saveAndCalc()">
            </div>
            <div class="grid grid-cols-4 gap-1 text-[9px]">
                <div class="col-span-2 flex items-center justify-between bg-slate-800 p-1 rounded">
                    <span class="text-slate-400">Type</span>
                    <select id="cw-${i}-range" class="bg-slate-700 text-white rounded outline-none persist" onchange="saveAndCalc()">
                        <option value="cac">CAC</option>
                        <option value="dist">DIST</option>
                    </select>
                </div>
                <div class="col-span-2 flex items-center justify-between bg-slate-800 p-1 rounded cw-skills-group">
                    <span class="text-slate-400">Ascension</span>
                    <select id="cw-${i}-ascension" class="bg-slate-700 text-white rounded outline-none persist w-12" onchange="saveAndCalc()">
                        <option value="0">0</option><option value="1">1</option><option value="2">2</option><option value="3">3</option>
                    </select>
                </div>
                <div class="col-span-4 flex items-center justify-between bg-slate-800 p-1 rounded cw-skills-group">
                    <span class="text-slate-400">Tier Skills</span>
                    <select id="cw-${i}-tier" class="bg-slate-700 text-white rounded outline-none persist" onchange="saveAndCalc()">
                        ${tierOptions}
                    </select>
                </div>

                <div class="bg-slate-800 p-1 rounded col-span-2">
                    <label class="block text-slate-500">Dégâts Base</label>
                    <div class="flex">
                        <input type="number" id="cw-${i}-base" value="60" class="w-full bg-transparent text-white persist outline-none" oninput="saveAndCalc()">
                        <select id="cw-${i}-base-unit" class="bg-slate-700 text-white text-[9px] rounded outline-none persist ml-1" onchange="saveAndCalc()">
                            <option value="1"> </option>
                            <option value="1000">K</option>
                            <option value="1000000">M</option>
                            <option value="1000000000">B</option>
                        </select>
                    </div>
                </div>
                <div class="bg-slate-800 p-1 rounded col-span-2">
                    <label class="block text-slate-500">% Dégat</label>
                    <input type="number" id="cw-${i}-pdegat" value="0" class="w-full bg-transparent text-white persist outline-none" oninput="saveAndCalc()">
                </div>
                <div class="bg-slate-800 p-1 rounded col-span-2">
                    <label class="block text-slate-500">PV Base</label>
                    <div class="flex">
                        <input type="number" id="cw-${i}-hp" value="1200" class="w-full bg-transparent text-white persist outline-none" oninput="saveAndCalc()">
                        <select id="cw-${i}-hp-unit" class="bg-slate-700 text-white text-[9px] rounded outline-none persist ml-1" onchange="saveAndCalc()">
                            <option value="1"> </option>
                            <option value="1000">K</option>
                            <option value="1000000">M</option>
                            <option value="1000000000">B</option>
                        </select>
                    </div>
                </div>
                <div class="bg-slate-800 p-1 rounded col-span-2">
                    <label class="block text-slate-500">% Santé</label>
                    <input type="number" id="cw-${i}-php" value="0" class="w-full bg-transparent text-white persist outline-none" oninput="saveAndCalc()">
                </div>
                
                <div class="bg-slate-800 p-1 rounded"><label class="block text-slate-500">CC %</label><input type="number" id="cw-${i}-ccc" value="80" class="w-full bg-transparent text-white persist" oninput="saveAndCalc()"></div>
                <div class="bg-slate-800 p-1 rounded"><label class="block text-slate-500">Dgt CC %</label><input type="number" id="cw-${i}-dcc" value="400" class="w-full bg-transparent text-white persist" oninput="saveAndCalc()"></div>
                <div class="bg-slate-800 p-1 rounded cw-block-group"><label class="block text-slate-500">Bloc %</label><input type="number" id="cw-${i}-block" value="10" class="w-full bg-transparent text-white persist" oninput="saveAndCalc()"></div>
                <div class="bg-slate-800 p-1 rounded"><label class="block text-slate-500">Vol Vie %</label><input type="number" id="cw-${i}-ls" value="20" class="w-full bg-transparent text-white persist" oninput="saveAndCalc()"></div>
                
                <div class="bg-slate-800 p-1 rounded"><label class="block text-slate-500">Dbl Ch. %</label><input type="number" id="cw-${i}-dc" value="100" class="w-full bg-transparent text-white persist" oninput="saveAndCalc()"></div>
                <div class="bg-slate-800 p-1 rounded"><label class="block text-slate-500">Vit Attq %</label><input type="number" id="cw-${i}-pvit" value="80" class="w-full bg-transparent text-white persist" oninput="saveAndCalc()"></div>
                <div class="bg-slate-800 p-1 rounded cw-regen-group"><label class="block text-slate-500">Regen %</label><input type="number" id="cw-${i}-regen" value="0" class="w-full bg-transparent text-white persist" oninput="saveAndCalc()"></div>
                <div class="bg-slate-800 p-1 rounded cw-skills-group"><label class="block text-slate-500">% Dgt Comp</label><input type="number" id="cw-${i}-sdmg" value="0" class="w-full bg-transparent text-white persist" oninput="saveAndCalc()"></div>
                
                <div class="bg-slate-800 p-1 rounded col-span-2 cw-skills-group"><label class="block text-slate-500">% Reduc CD</label><input type="number" id="cw-${i}-scdr" value="0" class="w-full bg-transparent text-white persist" oninput="saveAndCalc()"></div>
            </div>
        </div>
        `;
    }
    container.innerHTML = html;
}

function toggleClanWarUI() {
    const el = document.getElementById('g-show-clan-war');
    const isEnabled = el ? el.checked : false;
    const section = document.getElementById('clan-war-section');
    if (section) {
        if (isEnabled) section.classList.remove('hidden');
        else section.classList.add('hidden');
    }
    toggleFeatureUI();
}

function getClanPlayerEntity(index, globalSettings) {
    const type = document.getElementById(`cw-${index}-range`).value;
    const stats = {
        name: document.getElementById(`cw-${index}-name`).value.trim(),
        windup: type === 'cac' ? globalSettings.cacWindup : globalSettings.distWindup,
        recovery: type === 'cac' ? globalSettings.cacRecovery : globalSettings.distRecovery,
        fixedInt: type === 'cac' ? globalSettings.cacFixed : globalSettings.distFixed,
        doubleDelay: type === 'cac' ? globalSettings.cacDouble : globalSettings.distDouble,
        pvit: getNum(`cw-${index}-pvit`) / 100,
        ccc: getNum(`cw-${index}-ccc`) / 100,
        dcc: getNum(`cw-${index}-dcc`) / 100,
        block: getUseBlock() ? getNum(`cw-${index}-block`) / 100 : 0,
        ls: getNum(`cw-${index}-ls`) / 100,
        dc: getNum(`cw-${index}-dc`) / 100,
        rangeType: type,
        range: type === 'cac' ? globalSettings.rangeCac : globalSettings.rangeDist,
        regen: getUseRegen() ? getNum(`cw-${index}-regen`) / 100 : 0
    };

    const baseDmg = getNum(`cw-${index}-base`);
    const pdegat = getNum(`cw-${index}-pdegat`) / 100;
    const hpTotal = getNum(`cw-${index}-hp`);
    const php = getNum(`cw-${index}-php`) / 100;

    stats.baseDmg = baseDmg * (1 + pdegat);
    stats.hpTotal = hpTotal * (1 + php);
    stats.regenPerSec = stats.hpTotal * stats.regen;

    let ascLevel = parseInt(document.getElementById(`cw-${index}-ascension`)?.value || '0');
    let ascMult = ASCENSION_MULTS[ascLevel] || 1;
    let sdmg = getNum(`cw-${index}-sdmg`) / 100;
    let scdr = getNum(`cw-${index}-scdr`) / 100;

    let tier = parseInt(document.getElementById(`cw-${index}-tier`).value);
    let skillKeys = SKILL_TIERS[tier] || SKILL_TIERS[6];

    stats.skills = [];
    if (getUseSkills()) {
        for (let i = 0; i < 3; i++) {
            let skillId = skillKeys[i];
            if (skillId !== 'none' && SKILLS_DB[skillId]) {
                let sbase = SKILLS_DB[skillId];
                let isDot = sbase.dur > 0 && sbase.dmg > 0;
                stats.skills.push({
                    id: skillId,
                    name: sbase.name,
                    cd: sbase.cd * (1 - scdr),
                    dur: sbase.dur,
                    dmg: sbase.dmg * ascMult * (1 + sdmg),
                    hp: sbase.hp * ascMult,
                    isDot: isDot,
                    nextCastTime: 3,
                    activeBuffEnd: 0,
                    dotEnd: 0,
                    lastDotTick: 0
                });
            }
        }
    }

    const maxHp = stats.hpTotal * globalSettings.hpMult;
    const spd = 1 + stats.pvit;
    return {
        ...stats,
        hp: maxHp,
        maxHp: maxHp,
        pos: 0,
        nextAttackTime: 0,
        spellUsed: false,
        lastRegenTick: 0,
        tNorm: (stats.windup + stats.recovery) / spd + stats.fixedInt,
        tExtraDouble: stats.doubleDelay / spd
    };
}

async function runClanTournament() {
    const btn = document.getElementById('cw-run-btn-text');
    btn.innerText = "Tournoi en cours...";
    document.getElementById('cw-progress-container').classList.remove('hidden');
    document.getElementById('cw-results-section').classList.add('hidden');
    
    const g = getGlobalSettings();
    let players = [];
    for (let i = 1; i <= 50; i++) {
        const nameEl = document.getElementById(`cw-${i}-name`);
        if (nameEl && nameEl.value.trim()) {
            let p = getClanPlayerEntity(i, g);
            p.cwIndex = i;
            p.score = 0;
            p.matches = 0;
            p.wins = 0;
            players.push(p);
        }
    }

    if (players.length < 2) {
        alert("Il faut au moins 2 joueurs nommés pour lancer un tournoi.");
        btn.innerText = "Lancer le Tournoi";
        document.getElementById('cw-progress-container').classList.add('hidden');
        return;
    }

    let matchups = [];
    for (let i = 0; i < players.length; i++) {
        for (let j = i + 1; j < players.length; j++) {
            matchups.push({ p1: players[i], p2: players[j] });
        }
    }

    const totalMatchups = matchups.length;
    let completedMatchups = 0;

    const progressText = document.getElementById('cw-progress-text');
    const progressCount = document.getElementById('cw-progress-count');
    const progressBar = document.getElementById('cw-progress-bar');

    for (let m of matchups) {
        const sims = 1000;
        let winRateP1 = simulateCombatBatch(m.p1, m.p2, sims);
        let winRateP2 = 100 - winRateP1;

        m.p1.matches++;
        m.p2.matches++;
        m.p1.score += winRateP1; 
        m.p2.score += winRateP2;
        
        if(winRateP1 > 50) m.p1.wins++;
        else if (winRateP2 > 50) m.p2.wins++;

        completedMatchups++;
        progressText.innerText = `${m.p1.name} vs ${m.p2.name}`;
        progressCount.innerText = `${completedMatchups}/${totalMatchups}`;
        progressBar.style.width = ((completedMatchups / totalMatchups) * 100) + '%';
        
        if (completedMatchups % 3 === 0) {
            await new Promise(r => setTimeout(r, 10)); // allow UI update
        }
    }

    players.sort((a, b) => b.score - a.score);

    let lbHtml = '';
    players.forEach((p, index) => {
        let avgWinRate = (p.score / p.matches);
        let color = index === 0 ? 'text-yellow-400' : (index === 1 ? 'text-slate-300' : (index === 2 ? 'text-amber-600' : 'text-slate-500'));
        lbHtml += `
            <div class="flex justify-between items-center bg-slate-900/50 p-3 rounded-xl border border-slate-700/50">
                <div class="flex items-center gap-4">
                    <span class="text-xl font-black ${color}">#${index + 1}</span>
                    <span class="text-sm font-bold text-white">${p.name}</span>
                    <span class="text-[10px] text-slate-500 uppercase">(${p.rangeType.toUpperCase()})</span>
                </div>
                <div class="text-right">
                    <div class="text-lg font-black ${color}">${avgWinRate.toFixed(1)}% Win Rate Moyen</div>
                    <div class="text-[10px] text-slate-400">${p.wins} Adversaires Vaincus (${p.matches} matchs)</div>
                </div>
            </div>
        `;
    });

    document.getElementById('cw-leaderboard').innerHTML = lbHtml;
    const resultsSec = document.getElementById('cw-results-section');
    resultsSec.classList.remove('hidden');
    document.getElementById('cw-progress-container').classList.add('hidden');
    btn.innerText = "Lancer le Tournoi";
    
    // Scroll to results
    resultsSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Render the 50 configurators synchronously so they are in DOM before loadSaved()
renderClanWarUI();

// Redefine window.onload to ensure toggles are called after loading saved data
const origOnLoad = window.onload;
window.onload = () => {
    if (origOnLoad) origOnLoad();
    toggleClanWarUI();
    toggleSimplifiedClanWarUI();
};

function getUseBlock() {
    const el = document.getElementById('g-use-block');
    return el ? el.checked : false;
}

function copyPlayer1Stats() {
    // 1. Copy range mode
    modes.p2.range = modes.p1.range;
    document.getElementById('p2-range-cac').classList.toggle('active', modes.p2.range === 'cac');
    document.getElementById('p2-range-dist').classList.toggle('active', modes.p2.range === 'dist');

    // 2. Copy other inputs/selects by ID mapping p1 to p2
    const fieldsToCopy = [
        'ccc', 'dcc', 'block', 'ls', 'dc', 'pvit',
        'base', 'base-unit', 'pdegat',
        'ascension', 'tier', 'sdmg', 'scdr',
        'skill1-id', 'skill2-id', 'skill3-id',
        'hp', 'hp-unit', 'php', 'regen'
    ];

    fieldsToCopy.forEach(field => {
        const p1El = document.getElementById(`p1-${field}`);
        const p2El = document.getElementById(`p2-${field}`);
        if (p1El && p2El) {
            p2El.value = p1El.value;
        }
    });

    // 3. Trigger tier skills populate for player 2
    onTierChange('p2');

    // 4. Save and recalculate
    saveAndCalc();
}
function toggleFeatureUI() {
    const useSkills = getUseSkills();
    const useRegen = getUseRegen();
    const useBlock = getUseBlock();

    // 1. Skills visibility
    document.getElementById('p1-skills-section')?.classList.toggle('hidden', !useSkills);
    document.getElementById('p2-skills-section')?.classList.toggle('hidden', !useSkills);
    document.getElementById('g-roll-sdmg-group')?.classList.toggle('hidden', !useSkills);
    document.getElementById('g-roll-scdr-group')?.classList.toggle('hidden', !useSkills);
    document.querySelectorAll('.cw-skills-group').forEach(el => el.classList.toggle('hidden', !useSkills));

    // 2. Regen visibility
    document.getElementById('p1-regen-group')?.classList.toggle('hidden', !useRegen);
    document.getElementById('p2-regen-group')?.classList.toggle('hidden', !useRegen);
    document.getElementById('g-roll-regen-group')?.classList.toggle('hidden', !useRegen);
    document.querySelectorAll('.cw-regen-group').forEach(el => el.classList.toggle('hidden', !useRegen));

    // 3. Block visibility
    document.getElementById('p1-block-group')?.classList.toggle('hidden', !useBlock);
    document.getElementById('p2-block-group')?.classList.toggle('hidden', !useBlock);
    document.getElementById('g-roll-block-group')?.classList.toggle('hidden', !useBlock);
    document.querySelectorAll('.cw-block-group').forEach(el => el.classList.toggle('hidden', !useBlock));
}

// === NEW SIMPLIFIED CLAN WAR FUNCTIONS ===

function toggleSimplifiedClanWarUI() {
    const el = document.getElementById('g-simplified-clan-war');
    const isEnabled = el ? el.checked : false;
    const section = document.getElementById('simplified-clan-war-section');
    if (section) {
        if (isEnabled) section.classList.remove('hidden');
        else section.classList.add('hidden');
    }
}

function parsePowerValue(str) {
    str = str.toUpperCase().trim().replace(',', '.');
    let val = parseFloat(str) || 0;
    if (str.endsWith('K')) val *= 1e3;
    else if (str.endsWith('M')) val *= 1e6;
    else if (str.endsWith('B')) val *= 1e9;
    return val;
}

function parseSimplifiedClanWarInput(text, defaultPrefix) {
    if (!text) return [];
    const lines = text.split('\n');
    const players = [];
    let idx = 0;
    lines.forEach(line => {
        line = line.trim();
        if (!line) return;
        const parts = line.split(/\s+/);
        if (parts.length === 0) return;
        let powerStr = parts[parts.length - 1];
        let name = parts.slice(0, parts.length - 1).join(' ').trim();
        let power = parsePowerValue(powerStr);
        if (power <= 0) {
            power = parsePowerValue(line);
            name = "";
        }
        if (power <= 0) return;
        idx++;
        if (!name) name = `${defaultPrefix} ${idx}`;
        players.push({ name, power, originalIndex: idx - 1 });
    });
    return players.slice(0, 50);
}

function createSimplifiedPlayer(p, index, globalSettings, isAlly) {
    const type = 'dist'; // 100% Distance (Ranger)
    
    const maxCC = getNum('g-roll-ccc') || 12;
    const maxDCC = getNum('g-roll-dcc') || 80;
    const maxLS = getNum('g-roll-ls') || 20;
    const maxDC = getNum('g-roll-dc') || 20;
    const maxPVIT = getNum('g-roll-pvit') || 40;
    const maxPHP = getNum('g-roll-php') || 15;
    const maxPdegatCac = getNum('g-roll-pdegat-cac') || 50;

    let ccc = 0, dcc = 0, pvit = 0, ls = 0, dc = 0, php = 0, pdegat = 0;
    let windup = 0, recovery = 0, fixedInt = 0, doubleDelay = 0, range = 0;

    if (type === 'dist') {
        pvit = (3 * 0.65 * maxPVIT) / 100;
        dcc = (8 * 0.65 * maxDCC) / 100;
        ccc = (8 * 0.65 * maxCC) / 100;
        ls = (3 * 0.65 * maxLS) / 100;
        dc = (2 * 0.65 * maxDC) / 100;
        
        windup = globalSettings.distWindup;
        recovery = globalSettings.distRecovery;
        fixedInt = globalSettings.distFixed;
        doubleDelay = globalSettings.distDouble;
        range = globalSettings.rangeDist;
    } else { // cac
        pvit = (3 * 0.65 * maxPVIT) / 100;
        ls = (7 * 0.65 * maxLS) / 100;
        pdegat = (11 * 0.65 * maxPdegatCac) / 100;
        php = (3 * 0.65 * maxPHP) / 100;

        windup = globalSettings.cacWindup;
        recovery = globalSettings.cacRecovery;
        fixedInt = globalSettings.cacFixed;
        doubleDelay = globalSettings.cacDouble;
        range = globalSettings.rangeCac;
    }

    return {
        name: p.name,
        power: p.power,
        class: type,
        baseDmg: p.power,
        hpTotal: 15 * p.power,
        ccc, dcc, pvit, ls, dc, php, pdegat,
        windup, recovery, fixedInt, doubleDelay, range,
        block: 0,
        regen: 0,
        skills: [],
        originalIndex: p.originalIndex,
        isAlly: isAlly
    };
}

function instantiateSimplifiedCombatEntity(player, hpMult, globalSettings) {
    const combatBaseDmg = player.baseDmg * (1 + player.pdegat);
    const combatHpTotal = player.hpTotal * (1 + player.php);
    const maxHp = combatHpTotal * hpMult;
    const spd = 1 + player.pvit;
    return {
        ...player,
        baseDmg: combatBaseDmg,
        hpTotal: combatHpTotal,
        regenPerSec: 0,
        hp: maxHp,
        maxHp: maxHp,
        tNorm: (player.windup + player.recovery) / spd + player.fixedInt,
        tExtraDouble: player.doubleDelay / spd
    };
}

function calcHitDamageSimplified(attacker, target) {
    if (Math.random() < target.block) return { damage: 0, doubleCount: 0 };
    const d_base = attacker.baseDmg;
    const d_cc = d_base * (1.2 + attacker.dcc);
    let dc_chance = Math.min(1.0, attacker.dc);
    let doubleCount = (Math.random() < dc_chance) ? 1 : 0;
    let dmg = (Math.random() < attacker.ccc ? d_cc : d_base) * (1 + doubleCount);
    return { damage: dmg, doubleCount: doubleCount };
}

function runSingleMatchSimplified(c1, c2, g) {
    c1.nextAttackTime = 0;
    c2.nextAttackTime = 0;
    c1.pos = 0;
    c2.pos = g.arenaSize;
    
    const spd1 = 1 + c1.pvit;
    c1.tNorm = (c1.windup + c1.recovery) / spd1 + c1.fixedInt;
    c1.tExtraDouble = c1.doubleDelay / spd1;

    const spd2 = 1 + c2.pvit;
    c2.tNorm = (c2.windup + c2.recovery) / spd2 + c2.fixedInt;
    c2.tExtraDouble = c2.doubleDelay / spd2;

    let t = 0;
    const dt = 0.05;
    while (c1.hp > 0 && c2.hp > 0 && t < 180) {
        t += dt;
        let dist = Math.abs(c2.pos - c1.pos);
        if (dist > c1.range) c1.pos += g.moveSpeed * dt;
        if (dist > c2.range) c2.pos -= g.moveSpeed * dt;
        dist = Math.abs(c2.pos - c1.pos);

        if (t >= c1.nextAttackTime && dist <= c1.range) {
            const h = calcHitDamageSimplified(c1, c2);
            c2.hp -= h.damage; 
            c1.hp = Math.min(c1.maxHp, c1.hp + (h.damage * c1.ls));
            c1.nextAttackTime = t + (c1.tNorm + h.doubleCount * c1.tExtraDouble);
        }
        if (c2.hp > 0 && t >= c2.nextAttackTime && dist <= c2.range) {
            const h = calcHitDamageSimplified(c2, c1);
            c1.hp -= h.damage; 
            c2.hp = Math.min(c2.maxHp, c2.hp + (h.damage * c2.ls));
            c2.nextAttackTime = t + (c2.tNorm + h.doubleCount * c2.tExtraDouble);
        }
    }
    return c1.hp > 0 ? { winner: 'c1', hp: c1.hp } : { winner: 'c2', hp: c2.hp };
}

function formatNumberWithSpaces(n) {
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function resetScwButton() {
    const scwBtn = document.getElementById('scw-run-btn');
    if (scwBtn) {
        scwBtn.innerText = "Lancer la Simulation";
        scwBtn.className = "w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-all shadow-lg flex items-center justify-center gap-2";
    }
    window.scwIsRunning = false;
}

function renderBestPlanUI(bestPlan, brawlPoints) {
    document.getElementById('scw-indiv-points').innerText = `${bestPlan.totalIndivPoints} pts`;
    document.getElementById('scw-indiv-details').innerText = `${bestPlan.totalWins} victoires / ${bestPlan.totalAttacksUsed} attaques / ${bestPlan.cycles.filter(c => c.reset).length} resets`;
    document.getElementById('scw-total-points').innerText = `${brawlPoints + bestPlan.totalIndivPoints} pts`;

    document.getElementById('scw-ally-indiv-cell').innerText = `${bestPlan.totalIndivPoints} pts`;
    document.getElementById('scw-ally-total-cell').innerText = `${brawlPoints + bestPlan.totalIndivPoints} pts`;

    const scheduleEl = document.getElementById('scw-schedule');
    scheduleEl.innerHTML = '';

    if (bestPlan.cycles.length === 0) {
        scheduleEl.innerHTML = '<div class="text-xs text-slate-500 italic">Aucune attaque planifiée.</div>';
    } else {
        bestPlan.cycles.forEach(c => {
            const cycleDiv = document.createElement('div');
            cycleDiv.className = "p-4 bg-slate-900/80 border border-slate-800 rounded-xl space-y-2 mb-3";
            
            let resetText = c.reset ? `<span class="bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 px-2 py-0.5 rounded text-[8px]">RÉINITIALISATION DÉCLENCHÉE</span>` : `<span class="bg-amber-500/20 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded text-[8px]">PHASE FINALE</span>`;
            
            let html = `
                <div class="flex justify-between items-center border-b border-slate-800 pb-2">
                    <span class="text-xs font-black text-white uppercase tracking-wider">Cycle ${c.cycleNum}</span>
                    ${resetText}
                </div>
                <div class="space-y-1 text-xs">
            `;

            c.matches.forEach((m, idx) => {
                const wrColor = m.winRate >= 0.9 ? 'text-green-400' : (m.winRate >= 0.7 ? 'text-yellow-400' : 'text-red-400');
                const allyClassBadge = m.allyClass === 'cac' ? '<span class="text-blue-400 font-bold">[CAC]</span>' : '<span class="text-red-400 font-bold">[DIST]</span>';
                const enemyClassBadge = m.enemyClass === 'cac' ? '<span class="text-blue-400">[CAC]</span>' : '<span class="text-red-400">[DIST]</span>';
                
                html += `
                    <div class="flex justify-between items-center py-1 border-b border-slate-900/50 hover:bg-slate-950/20 px-1 rounded transition-colors">
                        <div class="flex items-center gap-1 flex-wrap">
                            <span class="text-slate-500 font-mono text-[10px]">#${idx+1}</span>
                            <span class="text-white font-bold">${m.allyName}</span> ${allyClassBadge} <span class="text-slate-400">(${formatNumber(m.allyPower)})</span>
                            <span class="text-cyan-400 font-bold px-1">➜</span>
                            <span class="text-slate-300">${m.enemyName}</span> ${enemyClassBadge} <span class="text-slate-400">(${formatNumber(m.enemyPower)})</span>
                        </div>
                        <div class="text-right flex items-center gap-4">
                            <span class="text-slate-400 font-mono text-[10px]">+${m.points} pts</span>
                            <span class="${wrColor} font-mono font-bold">${(m.winRate * 100).toFixed(0)}% Win</span>
                        </div>
                    </div>
                `;
            });

            html += `</div>`;
            if (c.reset) {
                html += `
                    <div class="text-center bg-cyan-500/5 border border-cyan-500/10 p-2 rounded-lg text-[10px] text-cyan-300 font-bold uppercase tracking-wider mt-2">
                        🔄 Équipe adverse réinitialisée ! Tous les ennemis redeviennent disponibles.
                    </div>
                `;
            }
            cycleDiv.innerHTML = html;
            scheduleEl.appendChild(cycleDiv);
        });
    }
}

async function runSimplifiedClanWar() {
    const scwBtn = document.getElementById('scw-run-btn');

    if (window.scwIsRunning) {
        resetScwButton();
        return;
    }

    const alliesText = document.getElementById('scw-allies-input').value;
    const enemiesText = document.getElementById('scw-enemies-input').value;

    const g = getGlobalSettings();
    const alliesRaw = parseSimplifiedClanWarInput(alliesText, 'Allié');
    const enemiesRaw = parseSimplifiedClanWarInput(enemiesText, 'Ennemi');

    if (alliesRaw.length === 0 || enemiesRaw.length === 0) {
        alert("Veuillez saisir au moins un joueur valide dans chaque équipe.");
        resetScwButton();
        return;
    }

    // Activer l'état d'exécution
    window.scwIsRunning = true;
    scwBtn.innerText = "Arrêter la Simulation";
    scwBtn.className = "w-full py-3 px-4 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl transition-all shadow-lg flex items-center justify-center gap-2";

    const progressContainer = document.getElementById('scw-progress-container');
    const progressText = document.getElementById('scw-progress-text');
    const progressBar = document.getElementById('scw-progress-bar');
    const progressCount = document.getElementById('scw-progress-count');
    const resultsContainer = document.getElementById('scw-results');

    progressContainer.classList.remove('hidden');
    resultsContainer.classList.add('hidden');

    const allies = alliesRaw.map((p, idx) => createSimplifiedPlayer(p, idx, g, true));
    const enemies = enemiesRaw.map((p, idx) => createSimplifiedPlayer(p, idx, g, false));

    // 1. Baston Générale
    progressText.innerText = "Simulation de la Baston Générale (100 matchs)...";
    progressBar.style.width = "5%";
    progressCount.innerText = "5%";
    await new Promise(r => setTimeout(r, 50));

    if (!window.scwIsRunning) {
        resetScwButton();
        progressContainer.classList.add('hidden');
        return;
    }

    let allyBrawlWins = 0;
    const brawlSims = 100;
    for (let s = 0; s < brawlSims; s++) {
        let activeAllies = allies.map(p => instantiateSimplifiedCombatEntity(p, 1, g));
        let activeEnemies = enemies.map(p => instantiateSimplifiedCombatEntity(p, 1, g));
        
        let aIdx = 0;
        let eIdx = 0;
        while (aIdx < activeAllies.length && eIdx < activeEnemies.length) {
            let a = activeAllies[aIdx];
            let e = activeEnemies[eIdx];
            let res = runSingleMatchSimplified(a, e, g);
            if (res.winner === 'c1') {
                eIdx++;
                a.hp = res.hp;
            } else {
                aIdx++;
                e.hp = res.hp;
            }
        }
        if (aIdx < activeAllies.length) {
            allyBrawlWins++;
        }
    }

    const brawlWinRate = (allyBrawlWins / brawlSims) * 100;
    const brawlPoints = brawlWinRate >= 50 ? 1000 : 0;
    const enemyBrawlPoints = 1000 - brawlPoints;

    if (!window.scwIsRunning) {
        resetScwButton();
        progressContainer.classList.add('hidden');
        return;
    }

    // 2. Précalcul des win rates individuels (HP x5)
    progressText.innerText = "Simulation des Combats Individuels (HP x5)...";
    const totalPairs = allies.length * enemies.length;
    let completedPairs = 0;

    const winRates = Array(allies.length).fill(0).map(() => Array(enemies.length).fill(0));

    for (let i = 0; i < allies.length; i++) {
        for (let j = 0; j < enemies.length; j++) {
            if (!window.scwIsRunning) {
                resetScwButton();
                progressContainer.classList.add('hidden');
                return;
            }

            let allyEntity = instantiateSimplifiedCombatEntity(allies[i], 5, g);
            let enemyEntity = instantiateSimplifiedCombatEntity(enemies[j], 5, g);
            
            let wins = 0;
            const indivSims = 100;
            for (let s = 0; s < indivSims; s++) {
                allyEntity.hp = allyEntity.maxHp;
                enemyEntity.hp = enemyEntity.maxHp;
                let res = runSingleMatchSimplified(allyEntity, enemyEntity, g);
                if (res.winner === 'c1') wins++;
            }
            winRates[i][j] = wins / indivSims;
            completedPairs++;

            if (completedPairs % 50 === 0 || completedPairs === totalPairs) {
                let pct = 5 + Math.round((completedPairs / totalPairs) * 85);
                progressBar.style.width = pct + "%";
                progressCount.innerText = pct + "%";
                progressText.innerText = `Simulation (100 duels par paire) : ${completedPairs}/${totalPairs} paires...`;
                await new Promise(r => setTimeout(r, 0));
            }
        }
    }

    // 3. Simulation de l'Équipe Adverse (sans stratégie)
    const sortedEnemies = enemies.map((p, idx) => ({ ...p, originalIndex: idx }))
                                 .sort((a, b) => b.power - a.power);

    const RA = Math.max(1, Math.floor(allies.length * 0.9));
    let allyDefeatedByEnemy = Array(allies.length).fill(false);
    let enemyIndivPoints = 0;
    let defeatedAlliesCount = 0;

    for (let k = 0; k < sortedEnemies.length; k++) {
        const enemyPlayer = sortedEnemies[k];
        const j_orig = enemyPlayer.originalIndex;
        const targets = [5 * k, 5 * k + 1, 5 * k + 2, 5 * k + 3, 5 * k + 4].map(idx => idx % allies.length);

        for (let a_idx of targets) {
            const enemyWinProb = 1 - winRates[a_idx][j_orig];
            if (Math.random() < enemyWinProb) {
                if (!allyDefeatedByEnemy[a_idx]) {
                    enemyIndivPoints += (50 - a_idx);
                    allyDefeatedByEnemy[a_idx] = true;
                    defeatedAlliesCount++;
                    if (defeatedAlliesCount === RA) {
                        allyDefeatedByEnemy.fill(false);
                        defeatedAlliesCount = 0;
                    }
                }
            }
        }
    }

    if (!window.scwIsRunning) {
        resetScwButton();
        progressContainer.classList.add('hidden');
        return;
    }

    // Affiche la structure des résultats de base (brawl et adverse)
    resultsContainer.classList.remove('hidden');
    document.getElementById('scw-brawl-result').innerText = brawlWinRate >= 50 ? "VICTOIRE" : "DÉFAITE";
    document.getElementById('scw-brawl-result').className = `text-xl font-black ${brawlWinRate >= 50 ? 'text-green-400' : 'text-red-400'}`;
    document.getElementById('scw-brawl-points').innerText = `${brawlPoints} pts (& ${brawlWinRate.toFixed(1)}% de victoires)`.replace('&', '');
    document.getElementById('scw-ally-brawl-cell').innerText = `${brawlPoints} pts`;
    document.getElementById('scw-enemy-brawl-cell').innerText = `${enemyBrawlPoints} pts`;
    document.getElementById('scw-enemy-indiv-cell').innerText = `${enemyIndivPoints} pts`;
    document.getElementById('scw-enemy-total-cell').innerText = `${enemyBrawlPoints + enemyIndivPoints} pts`;

    // 4. Boucle d'optimisation tactique continue
    const R = Math.max(1, Math.floor(enemies.length * 0.9));
    let bestPlan = null;
    let bestPlanPoints = -1;
    let totalScenariosTested = 0;

    // Défilement fluide vers les résultats
    if (resultsContainer.scrollIntoView) {
        resultsContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    while (window.scwIsRunning) {
        const batchSize = 1000;
        
        for (let run = 0; run < batchSize; run++) {
            const currentRunIndex = totalScenariosTested + run;
            const allyTickets = Array(allies.length).fill(5);
            let enemyDefeated = Array(enemies.length).fill(false);
            
            let cycles = [];
            let currentCycleMatches = [];
            let cycleDefeatedCount = 0;
            let totalIndivPoints = 0;
            let totalAttacksUsed = 0;
            let totalWins = 0;

            let searchActive = true;
            let cycleIndex = 1;

            while (searchActive) {
                let matchMadeThisPass = false;
                
                let enemyIndices = Array.from({ length: enemies.length }, (_, idx) => idx);
                if (currentRunIndex > 0) {
                    enemyIndices.sort((a, b) => {
                        let scoreA = (50 - a) * (1 + (Math.random() - 0.5) * 0.45);
                        let scoreB = (50 - b) * (1 + (Math.random() - 0.5) * 0.45);
                        return scoreB - scoreA;
                    });
                }
                
                for (let idx = 0; idx < enemyIndices.length; idx++) {
                    let j = enemyIndices[idx];
                    if (enemyDefeated[j]) continue;

                    let bestAlly = -1;
                    let bestWinRate = -1;

                    const thresholds = [0.90, 0.85, 0.80];
                    for (let tVal of thresholds) {
                        let candidates = [];
                        for (let i = 0; i < allies.length; i++) {
                            if (allyTickets[i] > 0 && winRates[i][j] >= tVal) {
                                let jitter = (currentRunIndex === 0) ? 0 : (Math.random() - 0.5) * 0.35;
                                candidates.push({ i, power: allies[i].power * (1 + jitter), wr: winRates[i][j] });
                            }
                        }
                        if (candidates.length > 0) {
                            candidates.sort((a, b) => a.power - b.power);
                            bestAlly = candidates[0].i;
                            bestWinRate = candidates[0].wr;
                            break;
                        }
                    }

                    if (bestAlly !== -1) {
                        allyTickets[bestAlly]--;
                        enemyDefeated[j] = true;
                        currentCycleMatches.push({
                            allyName: allies[bestAlly].name,
                            allyClass: allies[bestAlly].class,
                            allyPower: allies[bestAlly].power,
                            enemyName: enemies[j].name,
                            enemyClass: enemies[j].class,
                            enemyPower: enemies[j].power,
                            enemyOriginalIndex: j,
                            winRate: bestWinRate,
                            points: 50 - j
                        });
                        cycleDefeatedCount++;
                        totalIndivPoints += (50 - j);
                        totalAttacksUsed++;
                        if (bestWinRate >= 0.5) totalWins++;
                        matchMadeThisPass = true;

                        if (cycleDefeatedCount === R) {
                            cycles.push({
                                cycleNum: cycleIndex,
                                matches: [...currentCycleMatches],
                                reset: true
                            });
                            currentCycleMatches = [];
                            cycleDefeatedCount = 0;
                            enemyDefeated = Array(enemies.length).fill(false);
                            cycleIndex++;
                            break; 
                        }
                    }
                }

                if (cycleDefeatedCount > 0 && cycleDefeatedCount < R && !matchMadeThisPass) {
                    cycles.push({
                        cycleNum: cycleIndex,
                        matches: [...currentCycleMatches],
                        reset: false
                    });
                    searchActive = false;
                } else if (currentCycleMatches.length === 0 && !matchMadeThisPass) {
                    searchActive = false;
                }
            }

            if (totalIndivPoints > bestPlanPoints) {
                bestPlanPoints = totalIndivPoints;
                bestPlan = {
                    cycles,
                    totalIndivPoints,
                    totalAttacksUsed,
                    totalWins
                };
                
                renderBestPlanUI(bestPlan, brawlPoints);
                window.scwBestPlan = bestPlan;
            }
        }

        totalScenariosTested += batchSize;
        progressText.innerText = `Optimisation en cours (scénarios testés : ${formatNumberWithSpaces(totalScenariosTested)})...`;
        progressBar.style.width = "100%";
        progressCount.innerText = "Recherche en cours";
        
        await new Promise(r => setTimeout(r, 30));
    }

    resetScwButton();
    progressContainer.classList.add('hidden');
}

function copyDiscordSchedule() {
    if (!window.scwBestPlan || !window.scwBestPlan.cycles || window.scwBestPlan.cycles.length === 0) {
        alert("Aucun plan d'attaque à copier. Veuillez d'abord lancer la simulation.");
        return;
    }

    const plan = window.scwBestPlan;
    let text = `⚔️ **PLAN D'ATTAQUE OPTIMISÉ - GUERRE DE CLAN** ⚔️\n`;
    text += `📈 **Score individuel estimé** : ${plan.totalIndivPoints} pts (${plan.totalWins} victoires / ${plan.totalAttacksUsed} attaques)\n\n`;

    plan.cycles.forEach(c => {
        text += `🔹 **CYCLE ${c.cycleNum}** ${c.reset ? '(🔄 Avec Réinitialisation)' : '(🏁 Phase Finale)'}\n`;
        c.matches.forEach((m, idx) => {
            text += `  ${idx + 1}. **${m.allyName}** (${formatNumber(m.allyPower)}) ➜ **${m.enemyName}** (${formatNumber(m.enemyPower)}) | +${m.points} pts (${(m.winRate * 100).toFixed(0)}% Win)\n`;
        });
        if (c.reset) {
            text += `  *└ 🔄 Attendre la réinitialisation de l'équipe adverse pour passer au cycle suivant.*\n`;
        }
        text += `\n`;
    });

    navigator.clipboard.writeText(text).then(() => {
        const btn = document.getElementById('scw-copy-discord-btn');
        const originalText = btn.innerHTML;
        btn.innerHTML = '<span>✅ Copié !</span>';
        btn.classList.replace('bg-indigo-600', 'bg-green-600');
        setTimeout(() => {
            btn.innerHTML = originalText;
            btn.classList.replace('bg-green-600', 'bg-indigo-600');
        }, 2000);
    }).catch(err => {
        console.error("Erreur lors de la copie : ", err);
        alert("Impossible de copier automatiquement. Voici le texte à copier manuellement :\n\n" + text);
    });
}
