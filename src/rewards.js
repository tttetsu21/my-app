// ===== ステージ1クリア報酬 =====
// クリアすると、下の中からランダムに3つ出てきて、REWARD_PICKS 個 選べる
// tier: 報酬の格（1〜3）。高いほど出にくい / can: 選択肢に出せるか / apply: もらう（メッセージを返す）
// 報酬を受け取る s は { items, equips, perks }。perks はステージ2で効く特殊効果
import { ITEMS, ITEM_MAX, EQUIPS, RARITIES, equipStars } from './shared.js'

export const REWARD_PICKS = 2

export const REWARD_TIERS = {
  1: { label: 'ノーマル', color: '#e0e0e0', weight: 3 },
  2: { label: 'レア', color: '#5cb8ff', weight: 2 },
  3: { label: 'スーパーレア', color: '#ffd84d', weight: 1 },
}

const SLOT_NAMES = { weapon: '武器', armor: '防具' }

function giveItem(s, key, n = 1) {
  let got = 0
  for (let i = 0; i < n; i++) {
    if ((s.items[key] ?? 0) < ITEM_MAX) {
      s.items[key] = (s.items[key] ?? 0) + 1
      got += 1
    }
  }
  return got
}

// アイテムを chance の割合で1つ抽選
function rollItem() {
  let r = Math.random()
  for (const item of Object.values(ITEMS)) {
    if (r < item.chance) return item.key
    r -= item.chance
  }
  return 'onigiri'
}

// 今の装備より1つ上のレア度の装備（なければ null）
function nextEquip(s, slot) {
  const cur = s.equips[slot]
  if (!cur) return null
  const stars = equipStars(cur) + 1
  return Object.values(EQUIPS).find((e) => e.slot === slot && RARITIES[e.rarity].stars === stars)?.key ?? null
}

// ★3以上で、今の装備より強いもの
function rareCandidates(s, slot) {
  const cur = s.equips[slot] ? equipStars(s.equips[slot]) : 0
  return Object.values(EQUIPS).filter((e) => e.slot === slot && RARITIES[e.rarity].stars >= 3 && RARITIES[e.rarity].stars > cur)
}

function upgrade(slot) {
  return {
    name: `${SLOT_NAMES[slot]}を鍛える`,
    desc: `今の${SLOT_NAMES[slot]}のレア度を1つ上げる`,
    tier: 2,
    can: (s) => nextEquip(s, slot) !== null,
    apply: (s) => {
      const key = nextEquip(s, slot)
      const from = EQUIPS[s.equips[slot]].name
      s.equips[slot] = key
      s.equips[slot + 'N'] = 1
      return `${from} → ${'★'.repeat(equipStars(key))} ${EQUIPS[key].name} に 強化！`
    },
  }
}

function rareEquip(slot) {
  return {
    name: slot === 'weapon' ? '伝説の武器庫' : '伝説の防具庫',
    desc: `★3以上の${SLOT_NAMES[slot]}をランダムで1つ入手`,
    tier: 3,
    can: (s) => rareCandidates(s, slot).length > 0,
    apply: (s, rank = RANKS[0]) => {
      // レジェンドの出やすさは報酬ランクで変わる（エピックが候補にないときは必ずレジェンド）
      const list = rareCandidates(s, slot)
      const legend = list.find((e) => e.rarity === 'legend')
      const e = legend && (list.length === 1 || Math.random() < rank.legend) ? legend : list.find((x) => x.rarity === 'epic')
      s.equips[slot] = e.key
      s.equips[slot + 'N'] = 1
      return `${'★'.repeat(equipStars(e.key))} ${e.name} を 手に入れた！`
    },
  }
}

function itemPack(key, n, name, tier) {
  return {
    name,
    desc: `${ITEMS[key].name}を${n}つ入手`,
    tier,
    can: (s) => (s.items[key] ?? 0) < ITEM_MAX,
    apply: (s) => `${ITEMS[key].name}を ${giveItem(s, key, n)}つ 手に入れた！`,
  }
}

function perk(key, value, name, desc, tier, msg) {
  return {
    name,
    desc,
    tier,
    can: (s) => !s.perks[key],
    apply: (s) => {
      s.perks[key] = value
      return msg
    },
  }
}

export const REWARDS = {
  upWeapon: upgrade('weapon'),
  upArmor: upgrade('armor'),
  rareWeapon: rareEquip('weapon'),
  rareArmor: rareEquip('armor'),
  items3: {
    name: '食料の差し入れ',
    desc: 'アイテムをランダムで3つ入手',
    tier: 1,
    can: () => true,
    apply: (s) => {
      const got = []
      for (let i = 0; i < 3; i++) {
        const key = rollItem()
        if (giveItem(s, key)) got.push(ITEMS[key].name)
      }
      return got.length ? `${got.join('・')} を 手に入れた！` : 'アイテムが いっぱいで 持てなかった…'
    },
  },
  cake2: itemPack('cake', 2, '特製ケーキ', 2),
  juice2: itemPack('juice', 2, '元気ドリンク', 1),
  dango3: itemPack('dango', 3, 'だんご屋さん', 1),
  hpUp: perk('hp', 12, '体力づくり', 'ステージ2の 最大HP +12', 2, 'ステージ2で 最大HPが 12 増える！'),
  atkUp: perk('atk', 5, '力の修行', 'ステージ2の こうげき +5', 2, 'ステージ2で こうげきが 5 上がる！'),
  guard: perk('guard', 1, '鉄壁の守り', 'ステージ2で 受けるダメージ -1', 3, 'ステージ2で 受けるダメージが 1 減る！'),
  critZone: perk('critZone', 2, '会心の心得', 'クリティカルになる範囲が 2倍', 2, 'クリティカルが 出やすくなった！'),
  regen: perk('regen', 3, '癒やしの風', '敵のターンを たえるたび HP +3', 2, '敵のターンを たえるたび HPが 3 回復する！'),
}

// ===== 報酬ランク =====
// ステージ1のスコアが高いほどランクが上がり、格の高い報酬が出やすくなる
// weights: 格1〜3の出やすさ / legend: 伝説の武器庫・防具庫で★4が出る確率 / sure: 格3を必ず1つ入れる
export const RANKS = [
  { label: 'C', min: 0, color: '#c9c9e6', weights: { 1: 3, 2: 2, 3: 1 }, legend: 0.2 },
  { label: 'B', min: 15000, color: '#7dffb0', weights: { 1: 2, 2: 2, 3: 1.5 }, legend: 0.3 },
  { label: 'A', min: 30000, color: '#5cb8ff', weights: { 1: 1, 2: 2, 3: 2.5 }, legend: 0.45 },
  { label: 'S', min: 45000, color: '#ffd84d', weights: { 1: 0.5, 2: 1.5, 3: 3 }, legend: 0.6, sure: true },
]

export function rewardRank(score) {
  return [...RANKS].reverse().find((r) => score >= r.min)
}

// 次のランクまでの点数（最高ランクなら null）
export function nextRank(score) {
  return RANKS.find((r) => r.min > score) ?? null
}

// 出せる報酬の中から、ランクに応じた格の重みで3つ（重複なし）選ぶ
export function rollRewards(s, rank = RANKS[0], n = 3) {
  const pool = Object.keys(REWARDS).filter((k) => REWARDS[k].can(s))
  const w = (k) => rank.weights[REWARDS[k].tier]
  const out = []
  // ランクSは、格3（スーパーレア）を必ず1つ入れる
  if (rank.sure) {
    const top = pool.filter((k) => REWARDS[k].tier === 3)
    if (top.length) {
      const k = top[Math.floor(Math.random() * top.length)]
      out.push(k)
      pool.splice(pool.indexOf(k), 1)
    }
  }
  while (out.length < n && pool.length) {
    const total = pool.reduce((sum, k) => sum + w(k), 0)
    let r = Math.random() * total
    let i = 0
    for (; i < pool.length - 1; i++) {
      r -= w(pool[i])
      if (r < 0) break
    }
    out.push(pool.splice(i, 1)[0])
  }
  // 並び順はランダムに
  return out.sort(() => Math.random() - 0.5)
}

export const NO_PERKS = {}

// ステージ2の画面に出す、持っている特殊効果の短い説明
export function perkSummary(perks = {}) {
  const list = []
  if (perks.hp) list.push(`最大HP+${perks.hp}`)
  if (perks.atk) list.push(`こうげき+${perks.atk}`)
  if (perks.guard) list.push(`被ダメージ-${perks.guard}`)
  if (perks.critZone) list.push('会心の心得')
  if (perks.regen) list.push(`ターン毎HP+${perks.regen}`)
  return list
}
