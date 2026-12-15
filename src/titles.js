// ===== 称号と着せ替え（スキン）のアンロック =====
// 称号はステージクリアや特別な条件で手に入り、その称号に対応するスキンが解放される
// 称号の難しさ（tier：★1〜★4）が高いほど、レアで派手なスキンになる
import { SKINS, equipStars } from './shared.js'
import { loadSecretSkins } from './secret.js'

const TITLES_KEY = 'kanadoo-titles'
const SKIN_KEY = 'kanadoo-skin'
const SKIN_USES_KEY = 'kanadoo-skin-uses'

// check(g, end) が true なら獲得。g はゲーム状態、end は 'clear' か 'over'
// s1 / s2 はステージ1・2のどちらを遊んだか
export const TITLES = [
  // ★1
  {
    key: 'clear1',
    name: '弾幕デビュー',
    tier: 1,
    skin: 'mint',
    cond: 'ステージ1をクリアする',
    check: (g, end) => g.stage === 1 && end === 'clear',
  },
  {
    key: 'clear2',
    name: 'ターン制デビュー',
    tier: 1,
    skin: 'sakura',
    cond: 'ステージ2をクリアする',
    check: (g, end) => g.stage === 2 && end === 'clear',
  },
  {
    key: 'gear',
    name: '拾い上手',
    tier: 1,
    skin: 'lemon',
    cond: 'ステージ1で装備を拾う',
    check: (g) => g.stage === 1 && g.stats.gotEquip,
  },
  // ★2
  {
    key: 'normal1',
    name: '弾幕の使い手',
    tier: 2,
    skin: 'ocean',
    cond: 'ノーマル以上でステージ1をクリアする',
    check: (g, end) => g.stage === 1 && end === 'clear' && !g.easy,
  },
  {
    key: 'normal2',
    name: 'バトルの使い手',
    tier: 2,
    skin: 'ember',
    cond: 'ノーマル以上でステージ2をクリアする',
    check: (g, end) => g.stage === 2 && end === 'clear' && !g.easy,
  },
  {
    key: 'critical',
    name: '会心の一撃',
    tier: 2,
    skin: 'blade',
    cond: 'ステージ2の1回のバトルでクリティカルを3回出す',
    check: (g) => g.stage === 2 && g.battle.crits >= 3,
  },
  // ★3
  {
    key: 'hard1',
    name: '弾幕マスター',
    tier: 3,
    skin: 'nebula',
    cond: 'ハードでステージ1をクリアする',
    check: (g, end) => g.stage === 1 && end === 'clear' && g.hard,
  },
  {
    key: 'hard2',
    name: 'バトルマスター',
    tier: 3,
    skin: 'phantom',
    cond: 'ハードでステージ2をクリアする',
    check: (g, end) => g.stage === 2 && end === 'clear' && g.hard,
  },
  {
    key: 'nomiss1',
    name: '無傷の弾幕師',
    tier: 3,
    skin: 'aurora',
    cond: 'ノーマル以上でステージ1をノーミスでクリアする',
    check: (g, end) => g.stage === 1 && end === 'clear' && !g.easy && !g.stats.missed,
  },
  {
    key: 'barehand',
    name: '素手の勇者',
    tier: 3,
    skin: 'crimson',
    cond: 'ノーマル以上でステージ2をアイテムを使わずにクリアする',
    check: (g, end) => g.stage === 2 && end === 'clear' && !g.easy && g.battle.itemsUsed === 0,
  },
  {
    key: 'clapMaster',
    name: '見切りの達人',
    tier: 3,
    skin: 'clap',
    cond: 'ステージ2で必殺技「拍手喝采」をノーダメージで見切る',
    check: (g) => g.stage === 2 && g.battle.specialPerfect,
  },
  {
    key: 'legendGear',
    name: '伝説の発見者',
    tier: 3,
    skin: 'starlight',
    cond: 'ステージ1でレジェンド装備（★4）を拾う',
    check: (g) => g.stage === 1 && g.stats.gotLegend,
  },
  // ★4
  {
    key: 'hardNomiss',
    name: '伝説の回避王',
    tier: 4,
    skin: null, // レインボーは「虹をかける筋肉」で解放するようになった
    cond: 'ハードでステージ1をノーミスでクリアする',
    check: (g, end) => g.stage === 1 && end === 'clear' && g.hard && !g.stats.missed,
  },
  {
    key: 'unbreakable',
    name: '不屈の伝説',
    tier: 4,
    skin: 'phoenix',
    cond: 'ハードでステージ2を、HPを半分より減らさずにクリアする',
    check: (g, end) => g.stage === 2 && end === 'clear' && g.hard && g.battle.minHp > g.battle.maxHp / 2,
  },
  // ===== 隠しキャラクターで遊んで手に入る称号 =====
  // 四季：「まつおかうさぎ」で
  {
    key: 'spring',
    name: '春の訪れ',
    tier: 3,
    skin: 'spring',
    cond: '「まつおかうさぎ」で ノーマル以上のステージ1を ノーミスでクリアする',
    check: (g, end) => withSkin(g, 'usagiPink') && g.stage === 1 && end === 'clear' && !g.easy && !g.stats.missed,
  },
  {
    key: 'summer',
    name: '夏の陽ざし',
    tier: 3,
    skin: 'summer',
    cond: '「まつおかうさぎ」で ノーマル以上のステージ2を HP満タンでクリアする',
    check: (g, end) => withSkin(g, 'usagiPink') && g.stage === 2 && end === 'clear' && !g.easy && g.battle.hp >= g.battle.maxHp,
  },
  {
    key: 'autumn',
    name: '実りの秋',
    tier: 3,
    skin: 'autumn',
    cond: '「まつおかうさぎ」で ステージ1（どの難易度でもOK）で 武器と防具を 両方★4にする（クリア報酬でもOK）',
    reward: true, // クリア報酬を選んだあとにも調べる
    check: (g) => withSkin(g, 'usagiPink') && g.stage === 1 && bothLegend(g.equips),
  },
  {
    key: 'winter',
    name: '冬の静けさ',
    tier: 3,
    skin: 'winter',
    cond: '「まつおかうさぎ」で ステージ2（どの難易度でもOK）で スコア 100,000 点以上',
    check: (g) => withSkin(g, 'usagiPink') && g.stage === 2 && g.score >= 100000,
  },
  // 「むきおかうさぎ」で
  {
    key: 'macho1',
    name: '金剛の速攻',
    tier: 4,
    skin: 'diamond',
    cond: '「むきおかうさぎ」で ハードのステージ1を 80秒以内にクリアする',
    check: (g, end) => withSkin(g, 'usagiMacho') && g.stage === 1 && end === 'clear' && g.hard && !g.endless && g.time <= 80,
  },
  {
    key: 'macho2',
    name: '虹をかける筋肉',
    tier: 4,
    skin: 'rainbow',
    cond: '「むきおかうさぎ」で ハードのステージ2を アイテムを使わずにクリアする',
    check: (g, end) => withSkin(g, 'usagiMacho') && g.stage === 2 && end === 'clear' && g.hard && g.battle.itemsUsed === 0,
  },
]

// 武器と防具が両方★4か
function bothLegend(equips) {
  return ['weapon', 'armor'].every((s) => equips?.[s] && equipStars(equips[s]) >= 4)
}

// そのスキン（着せ替え）で遊んでいるか
function withSkin(g, key) {
  return g.skin?.key === key
}

// 称号の★の色（装備のレア度と同じ色づかい）
export const TIER_COLORS = { 1: '#e0e0e0', 2: '#5cb8ff', 3: '#c58bff', 4: '#ffd84d' }

// ===== スコアの称号 =====
// どのステージ・難易度でも、1回のプレイのスコアが score 以上なら獲得
const SCORE_TITLES = [
  { key: 'score1', name: 'スコアハンター', tier: 1, skin: 'bronze', score: 10000 },
  { key: 'score2', name: 'ハイスコアラー', tier: 2, skin: 'silver', score: 30000 },
  { key: 'score3', name: 'スコアマスター', tier: 3, skin: 'gold', score: 50000 },
  { key: 'score4', name: 'スコアの王者', tier: 4, skin: null, score: 70000 }, // ダイヤモンドは「金剛の速攻」で解放するようになった
]
for (const t of SCORE_TITLES) {
  TITLES.push({
    ...t,
    cond: `1回のプレイで スコア ${t.score.toLocaleString()} 点以上（どのステージでもOK）`,
    check: (g) => g.score >= t.score,
  })
}
// コレクション画面で★の順にならぶように
TITLES.sort((a, b) => a.tier - b.tier)

// まだ持っていない、次のスコア称号（なければ null）
export function nextScoreTitle(owned) {
  return TITLES.find((t) => t.score && t.skin && !owned.has(t.key)) ?? null
}

// ===== 保存（使えない環境でも落ちないように try/catch） =====
export function loadTitles() {
  try {
    const list = JSON.parse(localStorage.getItem(TITLES_KEY) ?? '[]')
    return new Set(Array.isArray(list) ? list : [])
  } catch {
    return new Set()
  }
}

function saveTitles(set) {
  try {
    localStorage.setItem(TITLES_KEY, JSON.stringify([...set]))
  } catch {
    /* 保存できなくてもゲームは続ける */
  }
}

// スキンが使えるか（default は最初から使える）
export function skinUnlocked(skinKey, titles) {
  if (skinKey === 'default') return true
  if (SKINS[skinKey]?.secret) return loadSecretSkins().has(skinKey) // 隠しキャラクターはコマンドで解放
  const u = SKINS[skinKey]?.unlockUses
  if (u) return (loadSkinUses()[u.skin] ?? 0) >= u.count // 使用回数で解放するキャラクター
  const t = TITLES.find((x) => x.skin === skinKey)
  return !!t && titles.has(t.key)
}

export function loadSkin() {
  try {
    const key = localStorage.getItem(SKIN_KEY)
    if (key && SKINS[key] && skinUnlocked(key, loadTitles())) return key
  } catch {
    /* 読めなければ default */
  }
  return 'default'
}

// キャラクター（スキン）ごとの使用回数：{ スキンのキー: 回数 }
export function loadSkinUses() {
  try {
    const obj = JSON.parse(localStorage.getItem(SKIN_USES_KEY) ?? '{}')
    return obj && typeof obj === 'object' ? obj : {}
  } catch {
    return {}
  }
}

// そのキャラクターで1回遊んだことを記録して、新しい回数の表を返す
export function addSkinUse(key) {
  const uses = loadSkinUses()
  uses[key] = (uses[key] ?? 0) + 1
  try {
    localStorage.setItem(SKIN_USES_KEY, JSON.stringify(uses))
  } catch {
    /* 保存できなくてもゲームは続ける */
  }
  return uses
}

export function saveSkin(key) {
  try {
    localStorage.setItem(SKIN_KEY, key)
  } catch {
    /* 保存できなくてもゲームは続ける */
  }
}

// ステージが終わったときに呼ぶ。新しく手に入れた称号を返して保存する
// ステージ1のクリア報酬を選んだあとに調べる称号（reward: true のものだけ）
// g の代わりに { stage, skin, equips } を渡す
export function checkRewardTitles(state) {
  const owned = loadTitles()
  const earned = TITLES.filter((t) => t.reward && !owned.has(t.key) && t.check(state, 'clear'))
  if (earned.length) {
    for (const t of earned) owned.add(t.key)
    saveTitles(owned)
  }
  return earned
}

export function checkTitles(g, end) {
  const owned = loadTitles()
  const earned = TITLES.filter((t) => !owned.has(t.key) && t.check(g, end))
  if (earned.length) {
    for (const t of earned) owned.add(t.key)
    saveTitles(owned)
  }
  return earned
}
