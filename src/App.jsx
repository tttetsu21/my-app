import { useEffect, useRef, useState } from 'react'
import './App.css'
import {
  W,
  ENDLESS,
  H,
  BOSS_SIZE,
  HAND_SIZE,
  ARM_IMGS,
  bossImg,
  handImg,
  ready,
  DIFFICULTIES,
  ITEMS,
  ITEM_MAX,
  NO_ITEMS,
  lv,
  addScore,
  scoreRate,
  SKIN_SCORE,
  burst,
  popup,
  updateAmbient,
  drawStars,
  drawParticles,
  drawShip,
  drawItemIcon,
  EQUIPS,
  RARITIES,
  NO_EQUIPS,
  rollEquip,
  equipStars,
  equipCount,
  setEquip,
  equipOf,
  equipEffect,
  drawEquipIcon,
  drawEquipHud,
  SKINS,
  skinTrail,
} from './shared.js'
import {
  TITLES,
  TIER_COLORS,
  loadTitles,
  loadSkin,
  saveSkin,
  loadSkinUses,
  addSkinUse,
  skinUnlocked,
  checkTitles,
  checkRewardTitles,
  nextScoreTitle,
} from './titles.js'
import { startBattle, updateBattle, drawBattle, battleKey, battlePointer, PRACTICE2, startPractice2 } from './stage2.js'
import { SECRETS, CMD_KEYS, keyLabel, commandText, secretFor, matchCommand, loadSecretSkins, unlockSecretSkin } from './secret.js'
import { REWARDS, REWARD_TIERS, rollRewards, NO_PERKS, perkSummary, rewardRank, nextRank } from './rewards.js'

// ===== ステージ1の設定 =====
const PHASES = ['スパイラル', 'リング＆狙い撃ち', 'カーブ旋風', '花火', '二重スパイラル']

// 練習モード（ステージ1）：1つのフェーズの弾幕をずっと続ける。残機は減らず、被弾した回数を数える
const PRACTICE1 = [
  ...PHASES.map((name, i) => ({ key: `phase${i}`, phase: i, name: `${i + 1}. ${name}`, note: '＋投げてくる手' })),
  { key: 'hands', phase: 0, name: '投げてくる手だけ', note: '回りながら自機を追ってくる' },
]

// 残りHPから今のフェーズ番号（0〜4）を求める
function phaseOf(boss) {
  const ratio = Math.max(0, boss.hp) / boss.maxHp
  return Math.min(PHASES.length - 1, Math.floor((1 - ratio) * PHASES.length))
}

// ベストスコアの読み書き（ステージ・難易度ごとに別々に保存。使えない環境でも落ちないように try/catch）
function bestKey(diff, stage) {
  return stage === 1 ? diff.bestKey : `${diff.bestKey}-stage2`
}
function loadBest(diff, stage) {
  try {
    return Number(localStorage.getItem(bestKey(diff, stage))) || 0
  } catch {
    return 0
  }
}
// ノーダメージでクリアした「ステージ-難易度」の記録（例：'1-normal'）
const PERFECT_KEY = 'kanadoo-perfect'
function loadPerfects() {
  try {
    const list = JSON.parse(localStorage.getItem(PERFECT_KEY) ?? '[]')
    return new Set(Array.isArray(list) ? list : [])
  } catch {
    return new Set()
  }
}
function savePerfect(stage, diff) {
  const set = loadPerfects()
  set.add(`${stage}-${diff.key}`)
  try {
    localStorage.setItem(PERFECT_KEY, JSON.stringify([...set]))
  } catch {
    /* 保存できなくてもゲームは続ける */
  }
  return set
}

function saveBest(diff, stage, score) {
  try {
    localStorage.setItem(bestKey(diff, stage), String(score))
  } catch {
    /* 保存できなくてもゲームは続ける */
  }
}

// ===== ゲーム状態の作成 =====
function createGame(diff = DIFFICULTIES.normal) {
  return {
    diff,
    stage: 1,
    items: { ...NO_ITEMS }, // 持っているアイテムの数（ステージ2で使う）
    perks: {}, // ステージ1クリア報酬の特殊効果（ステージ2で効く）
    equips: { ...NO_EQUIPS }, // 装備中の武器・防具（ステージ2で効果がある）
    skin: SKINS[loadSkin()], // 着せ替え
    stats: { gotEquip: false, gotLegend: false, missed: false }, // 称号のための記録（missed：被弾した）
    drops: [], // 画面上に落ちているアイテム・装備
    popups: [],
    easy: diff.key === 'easy',
    hard: diff.key === 'hard' || !!diff.endless, // エンドレスはハードの弾幕から
    endless: !!diff.endless,
    loop: 1, // エンドレスの周回数
    speedMul: 1, // エンドレス：周回ごとに弾が速くなる
    player: { x: W / 2, y: H - 80, r: 3, invuln: 2 },
    shots: [],
    bullets: [],
    particles: [],
    boss: { x: W / 2, y: 120, r: 38, hp: diff.hp, maxHp: diff.hp, t: 0, fire: 0, fire2: 0, fire3: 0, angle: 0, flash: 0, phase: 0, handCd: 2 },
    banner: 2,
    score: 0,
    lives: diff.lives,
    time: 0,
    shotCd: 0,
    stars: Array.from({ length: 70 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      s: 20 + Math.random() * 90,
    })),
  }
}

// extra には curve（曲がる速さ）や fuse（爆発までの秒数）を指定できる
// 弾の速さには難易度の倍率がかかる
function fire(g, x, y, angle, speed, r, color, extra) {
  const v = speed * g.diff.speed * (g.speedMul ?? 1)
  g.bullets.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, r, color, ...extra })
}

// ===== ボスの弾幕パターン =====
function bossAttack(g, dt) {
  const b = g.boss
  const hard = g.hard
  b.fire -= dt
  b.fire2 -= dt
  b.fire3 -= dt
  b.handCd -= dt

  // 全フェーズ共通：両手をくるくる回しながら自機めがけて投げる（後半ほど頻繁。ハードはさらに頻繁）
  if (b.handCd <= 0) {
    b.handCd = lv(g, 3.2 - b.phase * 0.3, 2.4 - b.phase * 0.3, 1.9 - b.phase * 0.25)
    for (const side of [-1, 1]) {
      const hx = b.x + side * 30
      const hy = b.y + 40
      const aim = Math.atan2(g.player.y - hy, g.player.x - hx) + side * 0.12
      // homing: 追尾する残り秒数（ずっと追尾すると避けられないので時間制限つき）
      fire(g, hx, hy, aim, 330, 14, '#fff6e0', { hand: side, rot: 0, spin: side * 12, homing: lv(g, 0.4, 0.7, 0.9) })
    }
  }
  if (g.practice?.key === 'hands') return

  if (b.phase === 0) {
    // フェーズ1：回転する4方向スパイラル
    // ハード：5方向に増え、さらに自機狙い3WAYが加わる
    if (b.fire <= 0) {
      b.fire = lv(g, 0.08, 0.06, 0.055)
      b.angle += 0.27
      const arms = lv(g, 3, 4, 5)
      for (let k = 0; k < arms; k++) {
        fire(g, b.x, b.y, b.angle + (k * Math.PI * 2) / arms, 150, 5, '#ff6b9d')
      }
    }
    if (hard && b.fire2 <= 0) {
      b.fire2 = 1.1
      aimedWay(g, 3, 0.2, 220, 5, '#ffd56b')
    }
  } else if (b.phase === 1) {
    // フェーズ2：全方位リング ＋ 自機狙い5WAY（ハード：リング36発・7WAY・間隔短め）
    if (b.fire <= 0) {
      b.fire = lv(g, 0.9, 0.7, 0.55)
      const n = lv(g, 20, 28, 36)
      const offset = Math.random() * Math.PI
      for (let k = 0; k < n; k++) {
        fire(g, b.x, b.y, offset + (k * Math.PI * 2) / n, 120, 6, '#6bc7ff')
      }
    }
    if (b.fire2 <= 0) {
      b.fire2 = lv(g, 1.3, 0.9, 0.7)
      aimedWay(g, lv(g, 3, 5, 7), lv(g, 0.22, 0.18, 0.15), 230, 5, '#ffd56b')
    }
  } else if (b.phase === 2) {
    // フェーズ3：カーブ旋風 … 右回り・左回りに曲がる弾が交差する（ハード：20発・強く曲がる）
    if (b.fire <= 0) {
      b.fire = lv(g, 0.6, 0.45, 0.38)
      b.angle += 0.3
      const n = lv(g, 12, 16, 20)
      const curve = lv(g, 0.9, 1.1, 1.35)
      for (let k = 0; k < n; k++) {
        const cw = k % 2 === 0
        fire(g, b.x, b.y, b.angle + (k * Math.PI * 2) / n, 135, 5, cw ? '#5cf2ff' : '#ff7ad9', {
          curve: cw ? curve : -curve,
        })
      }
    }
    if (b.fire2 <= 0) {
      b.fire2 = lv(g, 2.0, 1.6, 1.1)
      aimedWay(g, lv(g, 1, 3, 5), 0.25, 200, 6, '#ffffff')
    }
  } else if (b.phase === 3) {
    // フェーズ4：花火 … 大玉が飛んでいき、少しすると破裂して輪になる
    // ハード：玉が4発に増え、破裂後の弾が渦を巻くように曲がる。さらに自機狙いの小弾が加わる
    if (b.fire <= 0) {
      b.fire = lv(g, 1.3, 1.0, 0.85)
      for (let k = 0; k < lv(g, 2, 3, 4); k++) {
        const tx = 40 + Math.random() * (W - 80)
        const ty = 260 + Math.random() * 260
        const a = Math.atan2(ty - b.y, tx - b.x)
        fire(g, b.x, b.y, a, 170, 11, '#ffe066', { fuse: 0.8 + Math.random() * 0.5 })
      }
    }
    if (hard && b.fire2 <= 0) {
      b.fire2 = 0.6
      aimedWay(g, 1, 0, 260, 4, '#ff5c5c')
    }
  } else {
    // フェーズ5：逆回転の二重スパイラル ＋ リング（ハード：リングが太く速く、自機狙い弾も追加）
    if (b.fire <= 0) {
      b.fire = lv(g, 0.075, 0.05, 0.045)
      b.angle += 0.21
      const arms = lv(g, 2, 3, 3)
      for (let k = 0; k < arms; k++) {
        const base = (k * Math.PI * 2) / arms
        fire(g, b.x, b.y, b.angle + base, 135, 5, '#c58bff')
        fire(g, b.x, b.y, -b.angle + base, 135, 5, '#7dffb0')
      }
    }
    if (b.fire2 <= 0) {
      b.fire2 = lv(g, 1.7, 1.3, 1.0)
      const n = lv(g, 14, 20, 26)
      const offset = hard ? Math.random() * Math.PI : 0
      for (let k = 0; k < n; k++) {
        fire(g, b.x, b.y, offset + (k * Math.PI * 2) / n, 95, 8, '#ff9a5c')
      }
    }
    if (hard && b.fire3 <= 0) {
      b.fire3 = 1.4
      aimedWay(g, 3, 0.12, 240, 5, '#ff5c5c')
    }
  }
}

// 自機狙いの n-WAY 弾（spread はとなりの弾との角度差）
function aimedWay(g, n, spread, speed, r, color) {
  const b = g.boss
  const aim = Math.atan2(g.player.y - b.y, g.player.x - b.x)
  for (let k = 0; k < n; k++) {
    fire(g, b.x, b.y, aim + (k - (n - 1) / 2) * spread, speed, r, color)
  }
}

// 冬：武器か防具のどちらかのレア度を1上げる（持っていなければ★1を手に入れる）
function winterUpgrade(g) {
  const slots = ['weapon', 'armor'].filter((s) => !g.equips[s] || equipOf(s, equipStars(g.equips[s]) + 1))
  if (!slots.length) return
  const slot = slots[Math.floor(Math.random() * slots.length)]
  const key = equipOf(slot, g.equips[slot] ? equipStars(g.equips[slot]) + 1 : 1)
  setEquip(g.equips, slot, key)
  const e = EQUIPS[key]
  popup(g, g.player.x, g.player.y - 40, `❄ ${'★'.repeat(equipStars(key))} ${e.name} に強化！`, RARITIES[e.rarity].color)
}

// ===== アイテムのドロップ =====
function dropItem(g, x, y) {
  // chance の割合でアイテムの種類を抽選（春：おにぎりは出ない）
  const list = Object.values(ITEMS).filter((it) => !(g.skin?.fx1?.spring && it.key === 'onigiri'))
  let r = Math.random() * list.reduce((sum, it) => sum + it.chance, 0)
  let key = list[0].key
  for (const item of list) {
    if (r < item.chance) {
      key = item.key
      break
    }
    r -= item.chance
  }
  // 少し跳ね上がってから、ゆらゆら落ちてくる
  g.drops.push({ kind: 'item', key, x, y, vy: -120, t: 0 })
}

// 装備はレア度の重みで抽選（コモン60%・レア28%・エピック10%・レジェンド2%）
function dropEquip(g, x, y) {
  g.drops.push({ kind: 'equip', key: rollEquip(g.skin?.fx1?.spring ? 2 : 1), x, y, vy: -120, t: 0 })
}

// 装備を拾う：今の装備よりレア度が高ければ持ちかえる。そうでなければスコアに
function pickEquip(g, d) {
  const e = EQUIPS[d.key]
  const stars = equipStars(d.key)
  const color = RARITIES[e.rarity].color
  const cur = g.equips[e.slot]
  g.stats.gotEquip = true
  if (e.rarity === 'legend') g.stats.gotLegend = true
  if (!cur || equipStars(cur) < stars) {
    setEquip(g.equips, e.slot, d.key)
    popup(g, d.x, d.y - 16, `${'★'.repeat(stars)} ${e.name} GET!`, color)
    burst(g, d.x, d.y, color, 10 + stars * 10)
  } else if (cur === d.key && g.skin?.fx1?.stackEquip) {
    // 夏：同じ装備は重ねて持てる（ステージ2で効果が重なる）
    const n = equipCount(g.equips, e.slot) + 1
    g.equips[e.slot + 'N'] = n
    popup(g, d.x, d.y - 16, `${e.name} ×${n}!`, color)
    burst(g, d.x, d.y, color, 10 + stars * 10)
  } else {
    addScore(g, 300 * stars)
    popup(g, d.x, d.y - 16, `${e.name} +${Math.round(300 * stars * scoreRate(g))}`, color)
    burst(g, d.x, d.y, color, 10)
  }
}

function updateDrops(g, dt) {
  const p = g.player
  const magnet = g.skin?.fx1?.magnet // 緑まつおかうさぎ：アイテムを吸いよせる
  for (const d of g.drops) {
    d.t += dt
    d.vy = Math.min(90, d.vy + 220 * dt)
    d.y += d.vy * dt
    d.x = Math.max(16, Math.min(W - 16, d.x + Math.sin(d.t * 3) * 40 * dt))
    const dist = Math.hypot(d.x - p.x, d.y - p.y)
    if (magnet && dist < MAGNET_R && dist > 1) {
      d.x += ((p.x - d.x) / dist) * 260 * dt
      d.y += ((p.y - d.y) / dist) * 260 * dt
    }
    // 自機に触れたら拾う（弾の当たり判定より広め）
    if (dist < (magnet ? 44 : 24)) {
      d.dead = true
      if (d.kind === 'equip') {
        pickEquip(g, d)
        continue
      }
      if (d.kind === 'bomb') {
        g.bombs = Math.min(BOMB_MAX, g.bombs + 1)
        popup(g, d.x, d.y - 16, 'BOMB +1', '#ff9a3c')
        burst(g, d.x, d.y, '#ff9a3c', 12)
        continue
      }
      const item = ITEMS[d.key]
      if (g.endless) {
        // エンドレス：ステージ2が無いので、ケーキは残機+1、ほかはスコアに
        if (d.key === 'cake' && g.lives < ENDLESS_LIFE_MAX) {
          g.lives += 1
          popup(g, d.x, d.y - 16, '1UP!', '#ffc8ec')
        } else {
          addScore(g, 1000)
          popup(g, d.x, d.y - 16, `${item.name} +${Math.round(1000 * scoreRate(g))}`, '#fff3a0')
        }
      } else if ((g.items[d.key] ?? 0) < ITEM_MAX) {
        g.items[d.key] = (g.items[d.key] ?? 0) + 1
        popup(g, d.x, d.y - 16, `${item.name} GET!`, '#fff3a0')
      } else {
        addScore(g, 1000)
        popup(g, d.x, d.y - 16, '+1000', '#fff3a0')
      }
      burst(g, d.x, d.y, '#fff3a0', 12)
    }
  }
  g.drops = g.drops.filter((d) => !d.dead && d.y < H + 20)
}

// ===== エンドレスモード =====
const ENDLESS_LIFE_MAX = 9
const ENDLESS_HP_UP = 0.25 // 周回ごとにボスの体力 +25%
const ENDLESS_SPEED_UP = 0.07 // 周回ごとに弾の速さ +7%（最大1.6倍）

// ボスを倒したら次の周回へ（残機+1・ボスが強くなって復活）
function nextLoop(g) {
  const b = g.boss
  const p = g.player
  const bonus = 10000 * g.loop
  addScore(g, bonus)
  burst(g, b.x, b.y, '#ffd56b', 120)
  for (const e of g.bullets) if (Math.random() < 0.3) burst(g, e.x, e.y, e.color, 2)
  g.bullets = []
  g.loop += 1
  g.speedMul = Math.min(1.6, 1 + ENDLESS_SPEED_UP * (g.loop - 1))
  b.maxHp = Math.round(g.diff.hp * (1 + ENDLESS_HP_UP * (g.loop - 1)))
  b.hp = b.maxHp
  b.phase = 0
  b.handCd = 2
  b.fire = b.fire2 = b.fire3 = 1
  g.banner = 2.5
  if (g.skin?.fx1?.phaseGuard) addGuard(g)
  p.invuln = Math.max(p.invuln, 2.5)
  if (g.lives < ENDLESS_LIFE_MAX) g.lives += 1
  popup(g, W / 2, H / 2 - 40, `LOOP ${g.loop}！ +${Math.round(bonus * scoreRate(g))}  1UP`, '#c58bff')
}

// ===== レインボー：ボスを追いかける片腕 =====
const ARM_SPEED = 420
const ARM_R = 16 // 敵弾を消す範囲
const ARM_DMG = 15 // ボスに当たったときのダメージ
const ZIGZAG_W = 90 // 左腕のジグザグの振れ幅（px）
const ZIGZAG_T = 0.45 // 左腕のジグザグ1往復の秒数

function updateArms(g, dt, interval) {
  const b = g.boss
  const p = g.player
  g.arms ??= []
  g.armT = (g.armT ?? interval) - dt
  if (g.armT <= 0) {
    g.armT = interval
    // 右腕（-1）と左腕（1）を同時に飛ばす
    for (const side of [-1, 1]) {
      const x = p.x + side * 12
      const y = p.y - 10
      // bx, by：まっすぐボスへ向かう中心の位置（左腕はここから左右にジグザグにずれる）
      g.arms.push({ x, y, bx: x, by: y, vx: 0, vy: -ARM_SPEED, rot: 0, side, t: 0 })
    }
    burst(g, p.x, p.y - 10, '#ffffff', 8)
  }
  for (const a of g.arms) {
    a.t += dt
    // ボスの方へ向きを変える（1秒に最大6ラジアン）
    const cur = Math.atan2(a.vy, a.vx)
    let diff = Math.atan2(b.y - a.by, b.x - a.bx) - cur
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    const ang = cur + Math.max(-6 * dt, Math.min(6 * dt, diff))
    a.vx = Math.cos(ang) * ARM_SPEED
    a.vy = Math.sin(ang) * ARM_SPEED
    a.bx += a.vx * dt
    a.by += a.vy * dt
    // 右腕（画面の左から出る）はそのまま、左腕（画面の右から出る）は進む向きと直角にジグザグ
    // 三角波：ZIGZAG_T 秒で 左右に ZIGZAG_W px ずつ振れる（ボスの近くでは振れ幅を小さくして当てやすく）
    let off = 0
    if (a.side > 0) {
      const ph = (a.t / ZIGZAG_T) % 1
      const tri = ph < 0.25 ? ph * 4 : ph < 0.75 ? 2 - ph * 4 : ph * 4 - 4
      const near = Math.min(1, Math.hypot(b.x - a.bx, b.y - a.by) / 180)
      off = tri * ZIGZAG_W * near
    }
    a.x = a.bx - Math.sin(ang) * off
    a.y = a.by + Math.cos(ang) * off
    a.rot += a.side * 14 * dt
    // 通り道の敵弾を消す
    for (const e of g.bullets) {
      if (!e.dead && Math.hypot(e.x - a.x, e.y - a.y) < e.r + ARM_R) {
        e.dead = true
        addScore(g, 5)
        burst(g, e.x, e.y, e.color, 3)
      }
    }
    if (b.hp > 0 && Math.hypot(b.x - a.x, b.y - a.y) < b.r + ARM_R) {
      a.dead = true
      b.hp -= ARM_DMG
      b.flash = 0.2
      addScore(g, ARM_DMG * 10)
      burst(g, a.x, a.y, `hsl(${(a.t * 400) % 360},100%,70%)`, 24)
      popup(g, a.x, a.y - 20, `${ARM_DMG}!`, '#ffffff')
    }
  }
  g.bullets = g.bullets.filter((e) => !e.dead)
  g.arms = g.arms.filter((a) => !a.dead && a.t < 4)
}

// まつおかうさぎ：攻撃を1回無効にするガードを1つ増やす
function addGuard(g) {
  const p = g.player
  g.guards = (g.guards ?? 0) + 1
  popup(g, p.x, p.y - 24, 'フェーズ突破！ ガード+1', '#ffd6f0')
  burst(g, p.x, p.y, '#ffd6f0', 30)
}

// ===== 隠しスキンのステージ1効果 =====
const MAGNET_R = 130 // 緑：吸いよせる範囲
const BOMB_MAX = 5
const BOMB_DROP = 0.003 // 毒：ボスに弾を当てたときボムが落ちる確率
const SHIELD_OFF = 17 // 金：シールドの位置（自機の左右）
const SHIELD_R = 8
const BOMB_RECT = { x: 12, y: 50, w: 130, h: 22 } // ボム表示（タップで使える）

// ボム：画面の弾をすべて消し、ボスにダメージ。少しのあいだ無敵
function useBomb(g) {
  if (!(g.bombs > 0)) return
  g.bombs -= 1
  for (const e of g.bullets) {
    addScore(g, 10)
    if (Math.random() < 0.4) burst(g, e.x, e.y, e.color, 2)
  }
  g.bullets = []
  const b = g.boss
  b.hp -= 30
  b.flash = 0.3
  g.player.invuln = Math.max(g.player.invuln, 2)
  g.bombFlash = 0.5
  burst(g, g.player.x, g.player.y, '#ff9a3c', 60)
  popup(g, g.player.x, g.player.y - 24, 'BOMB!', '#ff9a3c')
}

// ===== 1フレーム分の更新。終了時は 'over' か 'clear' を返す =====
function update(g, dt, keys) {
  const fx1 = g.skin?.fx1 ?? {}
  g.time += dt
  updateAmbient(g, dt)

  // 自機の移動
  const p = g.player
  const slow = keys.has('Shift')
  const speed = slow ? 140 : 280
  let dx = 0
  let dy = 0
  if (keys.has('ArrowLeft') || keys.has('a')) dx -= 1
  if (keys.has('ArrowRight') || keys.has('d')) dx += 1
  if (keys.has('ArrowUp') || keys.has('w')) dy -= 1
  if (keys.has('ArrowDown') || keys.has('s')) dy += 1
  if (dx && dy) {
    dx *= Math.SQRT1_2
    dy *= Math.SQRT1_2
  }
  p.x = Math.max(10, Math.min(W - 10, p.x + dx * speed * dt))
  p.y = Math.max(10, Math.min(H - 10, p.y + dy * speed * dt))
  p.invuln = Math.max(0, p.invuln - dt)
  skinTrail(g, dt)
  const pr = g.practice
  if (pr) {
    pr.since += dt
    pr.best = Math.max(pr.best, pr.since)
  }

  // 自機ショット（自動連射）
  g.shotCd -= dt
  if (g.shotCd <= 0) {
    g.shotCd = 0.07
    g.shots.push({ x: p.x - 6, y: p.y - 10, vx: 0, vy: -700 }, { x: p.x + 6, y: p.y - 10, vx: 0, vy: -700 })
  }
  const b = g.boss
  for (const s of g.shots) {
    if (fx1.homing && b.hp > 0) {
      // 水色まつおかうさぎ：ショットがボスの方へ曲がる（1秒に最大7ラジアン）
      const cur = Math.atan2(s.vy, s.vx)
      let diff = Math.atan2(b.y - s.y, b.x - s.x) - cur
      diff = Math.atan2(Math.sin(diff), Math.cos(diff))
      const a = cur + Math.max(-7 * dt, Math.min(7 * dt, diff))
      s.vx = Math.cos(a) * 700
      s.vy = Math.sin(a) * 700
    }
    s.x += s.vx * dt
    s.y += s.vy * dt
    if (Math.hypot(s.x - b.x, s.y - b.y) < b.r + 4) {
      s.dead = true
      b.hp -= 1
      b.flash = 0.05
      addScore(g, 10)
      // 一定の確率でアイテムや装備を落とす（画面上には同時に3個まで）
      if (g.drops.length < 3 && !pr) {
        // ダイヤモンド：アイテムの代わりに装備が落ちる
        if (Math.random() < g.diff.dropRate * (fx1.autumn ? 2 : 1)) (fx1.equipOnly ? dropEquip : dropItem)(g, b.x, b.y + 30)
        else if (Math.random() < g.diff.equipRate) dropEquip(g, b.x, b.y + 30)
        else if (fx1.bomb && Math.random() < BOMB_DROP) g.drops.push({ kind: 'bomb', x: b.x, y: b.y + 30, vy: -120, t: 0 })
      }
    }
  }
  g.shots = g.shots.filter((s) => !s.dead && s.y > -20 && s.y < H + 20 && s.x > -20 && s.x < W + 20)

  // まつおか毒うさぎ：X キー（またはボム表示のタップ）でボム
  const bombKey = keys.has('x')
  if ((bombKey && !g.bombHeld) || g.bombReq) useBomb(g)
  g.bombHeld = bombKey
  g.bombReq = false
  g.bombFlash = Math.max(0, (g.bombFlash ?? 0) - dt)

  // 秋：15秒ごとにアイテムが出てくる
  if (fx1.autumn && !pr) {
    g.autumnT = (g.autumnT ?? fx1.autumn) - dt
    if (g.autumnT <= 0) {
      g.autumnT = fx1.autumn
      ;(fx1.equipOnly ? dropEquip : dropItem)(g, 40 + Math.random() * (W - 80), 60)
    }
  }
  updateDrops(g, dt)

  // ボスの移動と攻撃
  b.t += dt
  b.flash = Math.max(0, b.flash - dt)
  b.x = W / 2 + Math.sin(b.t * 0.7) * 120
  b.y = 120 + Math.sin(b.t * 1.3) * 20

  // フェーズが変わったら弾を消して、少し間を空ける
  g.banner = Math.max(0, g.banner - dt)
  if (pr) b.hp = b.maxHp
  const phase = pr ? b.phase : phaseOf(b)
  if (phase !== b.phase && b.hp > 0) {
    // まつおかうさぎ：フェーズを乗り切るたびに、攻撃を1回無効にできるガードが増える
    if (fx1.phaseGuard) addGuard(g)
    b.phase = phase
    for (const e of g.bullets) {
      addScore(g, 10)
      if (Math.random() < 0.3) burst(g, e.x, e.y, e.color, 2)
    }
    g.bullets = []
    b.fire = 1
    b.fire2 = 1.3
    b.fire3 = 1.6
    b.handCd = 2
    b.angle = 0
    g.banner = 2
  }
  bossAttack(g, dt)
  if (fx1.arm) updateArms(g, dt, fx1.arm)

  // 敵弾の移動
  const spawned = []
  for (const e of g.bullets) {
    if (e.curve) {
      // 速度ベクトルを回転させて弾を曲げる（曲がり方はだんだん弱まる）
      const c = Math.cos(e.curve * dt)
      const s = Math.sin(e.curve * dt)
      const vx = e.vx * c - e.vy * s
      e.vy = e.vx * s + e.vy * c
      e.vx = vx
      e.curve *= Math.exp(-0.6 * dt)
    }
    if (e.homing > 0) {
      // 追尾：自機の方向へ少しずつ向きを変える（1秒に最大2ラジアン）
      e.homing -= dt
      const cur = Math.atan2(e.vy, e.vx)
      let diff = Math.atan2(p.y - e.y, p.x - e.x) - cur
      diff = Math.atan2(Math.sin(diff), Math.cos(diff))
      const turn = Math.max(-2 * dt, Math.min(2 * dt, diff))
      const sp = Math.hypot(e.vx, e.vy)
      e.vx = Math.cos(cur + turn) * sp
      e.vy = Math.sin(cur + turn) * sp
    }
    e.x += e.vx * dt
    e.y += e.vy * dt
    if (e.spin) e.rot += e.spin * dt
    if (e.fuse !== undefined) {
      e.fuse -= dt
      if (e.fuse <= 0) {
        // 花火の破裂
        e.dead = true
        burst(g, e.x, e.y, '#ffe066', 12)
        // ハードは破裂後の弾が多く、渦を巻くように曲がる
        const n = lv(g, 10, 14, 18)
        const v = 115 * g.diff.speed
        const swirl = g.hard ? (Math.random() < 0.5 ? 0.9 : -0.9) : 0
        const offset = Math.random() * Math.PI
        for (let k = 0; k < n; k++) {
          const a = offset + (k * Math.PI * 2) / n
          spawned.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 4, color: '#ff9a3c', curve: swirl })
        }
      }
    }
  }
  g.bullets = g.bullets
    .filter((e) => !e.dead && e.x > -20 && e.x < W + 20 && e.y > -20 && e.y < H + 20)
    .concat(spawned)

  // 金まつおかうさぎ：左右のシールドに当たった弾は消える
  if (fx1.shields) {
    for (const e of g.bullets) {
      for (const side of [-1, 1]) {
        if (!e.dead && Math.hypot(e.x - (p.x + side * SHIELD_OFF), e.y - p.y) < e.r + SHIELD_R) {
          e.dead = true
          addScore(g, 5)
          burst(g, e.x, e.y, '#ffd84d', 4)
        }
      }
    }
    g.bullets = g.bullets.filter((e) => !e.dead)
  }

  // むきおかうさぎ：被弾せずに一定時間よけ続けるたびに残機+1（被弾するとカウントは0から）
  if (fx1.dodgeLife && !pr) {
    g.dodgeT = (g.dodgeT ?? 0) + dt
    if (g.dodgeT >= fx1.dodgeLife) {
      g.dodgeT = 0
      g.lives += 1
      popup(g, p.x, p.y - 24, '1UP!', '#ffc8ec')
      burst(g, p.x, p.y, '#ffc8ec', 30)
    }
  }

  // 被弾判定
  if (p.invuln === 0) {
    for (const e of g.bullets) {
      if (Math.hypot(e.x - p.x, e.y - p.y) < e.r + p.r && g.guards > 0 && !pr) {
        // まつおかうさぎ：ガードで攻撃を無効化（ミスには数えない）
        g.guards -= 1
        burst(g, p.x, p.y, '#ffd6f0', 30)
        popup(g, p.x, p.y - 24, 'ガード！', '#ffd6f0')
        p.invuln = 1
        break
      }
      if (Math.hypot(e.x - p.x, e.y - p.y) < e.r + p.r && pr) {
        // 練習：残機は減らさず、回数だけ数える
        pr.hits += 1
        pr.since = 0
        burst(g, p.x, p.y, '#ffffff', 40)
        popup(g, p.x, p.y - 24, '被弾！', '#ff6b6b')
        g.bullets = []
        p.invuln = 1.5
        break
      }
      if (Math.hypot(e.x - p.x, e.y - p.y) < e.r + p.r) {
        // むきおかうさぎ：被弾しても残機は半分だけ減る
        g.lives -= 1 - (fx1.damageCut ?? 0)
        g.stats.missed = true
        g.dodgeT = 0
        burst(g, p.x, p.y, '#ffffff', 40)
        if (fx1.winter && Math.random() < fx1.winter) winterUpgrade(g)
        g.bullets = []
        if (g.lives <= 0.001) return 'over'
        p.invuln = 2
        break
      }
    }
  }

  // エンドレス・練習：終了ボタン
  if (g.quitReq) return 'over'

  // ボス撃破
  if (b.hp <= 0 && g.endless) {
    nextLoop(g)
    return null
  }
  if (b.hp <= 0) {
    burst(g, b.x, b.y, '#ffd56b', 120)
    g.bullets = []
    // タイムボーナスの基準時間はボスの体力に比例（ノーマル180秒・ハード240秒）
    const par = (180 * b.maxHp) / DIFFICULTIES.normal.hp
    // 残った残機は1機5000点に換算
    const lifePts = g.lives * 5000
    const timePts = Math.max(0, Math.floor(par - g.time)) * 100
    addScore(g, lifePts)
    addScore(g, timePts)
    g.clearBonus = {
      lives: g.lives,
      life: Math.round(lifePts * scoreRate(g)),
      time: Math.round(timePts * scoreRate(g)),
    }
    return 'clear'
  }
  return null
}

// ===== 描画 =====
function draw(ctx, g, screen) {
  drawStars(ctx, g)

  // ボス
  const b = g.boss
  if (b.hp > 0 && ready(bossImg)) {
    // ゆらゆら揺れながら描く。被弾中は明るく光らせる
    ctx.save()
    ctx.translate(b.x, b.y)
    ctx.rotate(Math.sin(b.t * 2) * 0.12)
    if (b.flash > 0) ctx.filter = 'brightness(1.8)'
    ctx.drawImage(bossImg, -BOSS_SIZE / 2, -BOSS_SIZE / 2, BOSS_SIZE, BOSS_SIZE)
    ctx.restore()
  } else if (b.hp > 0) {
    const grad = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, b.r)
    grad.addColorStop(0, b.flash > 0 ? '#ffffff' : '#ffe0f0')
    grad.addColorStop(1, b.flash > 0 ? '#ffb0d0' : '#d1366f')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
    ctx.fill()
  }

  // レインボーの片腕（虹色に光る）
  for (const a of g.arms ?? []) {
    ctx.save()
    ctx.translate(a.x, a.y)
    ctx.shadowColor = `hsl(${(a.t * 400) % 360},100%,65%)`
    ctx.shadowBlur = 14
    ctx.rotate(a.rot)
    const armImg = ARM_IMGS[a.side]
    if (ready(armImg)) {
      const h = 40
      const w = (h * armImg.naturalWidth) / armImg.naturalHeight
      ctx.drawImage(armImg, -w / 2, -h / 2, w, h)
    } else {
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(0, 0, ARM_R, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // 自機ショット
  ctx.fillStyle = '#9ef0ff'
  for (const s of g.shots) {
    if (s.vx) {
      // ホーミング中のショットは進む向きに傾ける
      ctx.save()
      ctx.translate(s.x, s.y)
      ctx.rotate(Math.atan2(s.vy, s.vx) + Math.PI / 2)
      ctx.fillRect(-1.5, -8, 3, 12)
      ctx.restore()
    } else ctx.fillRect(s.x - 1.5, s.y - 8, 3, 12)
  }

  // 落ちているアイテム・装備（光る輪で目立たせる。装備はレア度の色、レアなほど輪が大きい）
  for (const d of g.drops) {
    ctx.globalAlpha = 0.5 + Math.sin(d.t * 8) * 0.3
    ctx.lineWidth = 2
    if (d.kind === 'equip') {
      const stars = equipStars(d.key)
      ctx.strokeStyle = RARITIES[EQUIPS[d.key].rarity].color
      for (let i = 0; i < Math.min(stars, 2); i++) {
        ctx.beginPath()
        ctx.arc(d.x, d.y, 15 + i * 5 + (stars >= 3 ? Math.sin(d.t * 6) * 3 : 0), 0, Math.PI * 2)
        ctx.stroke()
      }
    } else {
      ctx.strokeStyle = d.kind === 'bomb' ? '#ff9a3c' : '#fff3a0'
      ctx.beginPath()
      ctx.arc(d.x, d.y, 15, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    if (d.kind === 'equip') drawEquipIcon(ctx, d.key, d.x, d.y, 20)
    else if (d.kind === 'bomb') drawBombIcon(ctx, d.x, d.y, 9)
    else drawItemIcon(ctx, d.key, d.x, d.y, 18)
  }

  // 自機
  if (screen === 'playing') {
    drawShip(ctx, g.player, { skin: g.skin })
    if (g.skin?.fx1?.shields) {
      // 金まつおかうさぎの左右のシールド
      const p = g.player
      ctx.save()
      ctx.shadowColor = '#ffd84d'
      ctx.shadowBlur = 8
      ctx.strokeStyle = '#ffd84d'
      ctx.fillStyle = 'rgba(255,216,77,0.35)'
      ctx.lineWidth = 2
      for (const side of [-1, 1]) {
        ctx.beginPath()
        ctx.ellipse(p.x + side * SHIELD_OFF, p.y, 4, SHIELD_R + 2, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      }
      ctx.restore()
    }
  }

  // 敵弾
  for (const e of g.bullets) {
    if (e.hand && ready(handImg)) {
      // 手：回転させて描く。右手は左右反転
      ctx.save()
      ctx.translate(e.x, e.y)
      ctx.rotate(e.rot)
      ctx.scale(e.hand, 1)
      ctx.drawImage(handImg, -HAND_SIZE / 2, -HAND_SIZE / 2, HAND_SIZE, HAND_SIZE)
      ctx.restore()
      continue
    }
    ctx.fillStyle = e.color
    ctx.beginPath()
    ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(e.x, e.y, e.r * 0.5, 0, Math.PI * 2)
    ctx.fill()
  }

  // パーティクル・浮かぶ文字
  drawParticles(ctx, g)

  // ボムの光
  if (g.bombFlash > 0) {
    ctx.fillStyle = `rgba(255,170,90,${g.bombFlash * 0.6})`
    ctx.fillRect(0, 0, W, H)
  }

  // HUD
  if (screen !== 'title') {
    ctx.fillStyle = 'rgba(255,255,255,0.15)'
    ctx.fillRect(20, 16, W - 40, 6)
    ctx.fillStyle = '#ff6b9d'
    ctx.fillRect(20, 16, ((W - 40) * Math.max(0, b.hp)) / b.maxHp, 6)

    ctx.fillStyle = '#ffffff'
    ctx.font = '14px system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(`SCORE ${g.score}`, 20, 42)
    const fx1 = g.skin?.fx1 ?? {}
    if (fx1.bomb) {
      ctx.fillStyle = '#ff9a3c'
      ctx.fillText(`BOMB ${'●'.repeat(g.bombs ?? 0) || '-'}（X）`, BOMB_RECT.x + 8, BOMB_RECT.y + 16)
    }
    if (fx1.phaseGuard) {
      ctx.fillStyle = '#ffd6f0'
      ctx.fillText(`ガード ${'◆'.repeat(g.guards ?? 0) || '-'}`, 20, 62)
    }
    if (fx1.dodgeLife && !g.practice) {
      ctx.fillStyle = '#ffc8ec'
      ctx.fillText(`よけ ${Math.floor(g.dodgeT ?? 0)}/${fx1.dodgeLife}秒`, 20, fx1.bomb ? 84 : 62)
    }
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'right'
    if (g.practice) ctx.fillText(`被弾 ${g.practice.hits} ／ ノーミス最長 ${g.practice.best.toFixed(1)}s`, W - 20, 42)
    else ctx.fillText(`${'♥'.repeat(Math.max(0, Math.floor(g.lives + 0.001)))}${g.lives % 1 >= 0.25 ? '♡' : ''}  ${g.time.toFixed(1)}s`, W - 20, 42)
    ctx.textAlign = 'center'
    ctx.fillStyle = lv(g, '#9dffc4', '#c9c9e6', '#ff8a8a')
    if (g.endless) ctx.fillStyle = ENDLESS.color
    if (g.practice) {
      ctx.fillStyle = '#7ff6ff'
      ctx.fillText(`練習 ${g.diff.label}`, W / 2, 42)
      ctx.textAlign = 'left'
      ctx.fillText(`練習：${g.practice.name}　（Esc・終了ボタンで おわる）`, 20, H - 20)
      ctx.textAlign = 'center'
    } else {
      ctx.fillText(`${g.endless ? `ENDLESS LOOP ${g.loop}` : g.diff.label}  PHASE ${b.phase + 1}/${PHASES.length}`, W / 2, 42)
      drawItemCounts(ctx, g, 20, H - 20)
      drawEquipHud(ctx, g, 140, H - 20)
    }

    // フェーズ名の表示（切り替わった直後だけ）
    if (screen === 'playing' && g.banner > 0) {
      ctx.globalAlpha = Math.min(1, g.banner)
      ctx.fillStyle = '#ff8fb8'
      ctx.font = 'bold 26px system-ui, sans-serif'
      ctx.fillText(g.practice ? `練習：${g.practice.name}` : g.endless && b.phase === 0 ? `LOOP ${g.loop}  ${PHASES[b.phase]}` : PHASES[b.phase], W / 2, H / 2)
      ctx.globalAlpha = 1
    }
  }
}

// ボムのアイコン
function drawBombIcon(ctx, x, y, r) {
  ctx.fillStyle = '#2a2a3a'
  ctx.beginPath()
  ctx.arc(x, y + 2, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#c8a26b'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x + r * 0.5, y - r * 0.5)
  ctx.quadraticCurveTo(x + r, y - r * 1.4, x + r * 1.3, y - r * 1.1)
  ctx.stroke()
  ctx.fillStyle = '#ffdd55'
  ctx.beginPath()
  ctx.arc(x + r * 1.3, y - r * 1.1, 2.5, 0, Math.PI * 2)
  ctx.fill()
}

// 左下に持っているアイテムの数を表示
function drawItemCounts(ctx, g, x, y) {
  ctx.font = '14px system-ui, sans-serif'
  ctx.textAlign = 'left'
  for (const key of Object.keys(ITEMS)) {
    drawItemIcon(ctx, key, x + 8, y - 5, 14)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(`×${g.items[key] ?? 0}`, x + 18, y)
    x += 50
  }
}

// タイトル画面に出す難易度の説明（ステージごと）
const DIFF_NOTES = {
  1: {
    easy: '弾が遅く・少なめ。アイテムが出やすい。残機5。スコア0.5倍',
    normal: '標準の難しさ。残機5',
    hard: '弾が速く・多く・新しい攻撃も追加！ 残機3。スコア1.5倍',
  },
  2: {
    easy: '弾が遅く・少なめ。HPとこうげきが高め。黄色い矢は出ない。スコア0.5倍',
    normal: '標準の難しさ。黄色い矢（反対側に回り込む）が出る',
    hard: '弾が速く・多く・ボスのHPも多い！ スコア1.5倍',
  },
}

const STAGES = [
  { stage: 1, label: 'STAGE 1', sub: '弾幕シューティング' },
  { stage: 2, label: 'STAGE 2', sub: 'ターン制バトル' },
]


// スキンの見本（小さなキャンバスに描く。虹色などは動かす）
function SkinPreview({ skin, locked }) {
  const ref = useRef(null)
  useEffect(() => {
    const ctx = ref.current.getContext('2d')
    // ロック中は黒いシルエット
    const shown = locked ? { ...skin, color: '#2a2a4a', color2: '#2a2a4a', glow: false, rainbow: false, dark: true } : skin
    let raf
    const paint = () => {
      ctx.clearRect(0, 0, 56, 56)
      drawShip(ctx, { x: 28, y: 28, r: 1, invuln: 0 }, { scale: 1.3, skin: shown })
      if (!locked && (skin.rainbow || skin.shape === 'star' || skin.shape === 'phoenix' || skin.shape === 'clap' || skin.shape === 'gem')) raf = requestAnimationFrame(paint)
    }
    paint()
    return () => cancelAnimationFrame(raf)
  }, [skin, locked])
  return <canvas ref={ref} width={56} height={56} className="skin-preview" />
}

// ===== React コンポーネント =====
export default function App() {
  const canvasRef = useRef(null)
  const gameRef = useRef(null)
  const screenRef = useRef('title')
  const keysRef = useRef(new Set())
  const dragRef = useRef(null)
  const diffRef = useRef(DIFFICULTIES.normal)
  const stageRef = useRef(1)
  const resultRef = useRef(null)
  const [screen, setScreen] = useState('title')
  const [diff, setDiffState] = useState(DIFFICULTIES.normal)
  const [stage, setStageState] = useState(1)
  const [result, setResult] = useState(null)
  const [titles, setTitles] = useState(() => loadTitles()) // 獲得した称号
  const [perfects, setPerfects] = useState(() => loadPerfects()) // ノーダメージでクリアしたステージ
  const [skinKey, setSkinKey] = useState(() => loadSkin()) // 選んでいるスキン
  const [secrets, setSecrets] = useState(() => loadSecretSkins()) // 解放した隠しキャラクター
  const [skinUses, setSkinUses] = useState(() => loadSkinUses()) // キャラクターごとの使用回数
  const [cmd, setCmd] = useState({ keys: [], msg: '' }) // コマンド入力画面の入力中のキー
  const [practiceRage, setPracticeRage] = useState(false) // 練習：ステージ2の怒り状態
  const [practiceLast, setPracticeLast] = useState(null) // 練習：さっきの結果
  const cmdBufRef = useRef([])
  const cmdBackRef = useRef('title') // コマンド入力画面から戻る先

  const chooseSkin = (key) => {
    if (!skinUnlocked(key, titles)) return
    saveSkin(key)
    setSkinKey(key)
    if (gameRef.current) gameRef.current.skin = SKINS[key]
  }

  const openCollection = () => {
    screenRef.current = 'collection'
    setScreen('collection')
  }

  // ===== 隠しコマンド入力 =====
  const openCommand = () => {
    cmdBackRef.current = screenRef.current
    cmdBufRef.current = []
    setCmd({ keys: [], msg: '' })
    screenRef.current = 'command'
    setScreen('command')
  }
  const closeCommand = () => {
    screenRef.current = cmdBackRef.current
    setScreen(cmdBackRef.current)
  }
  const inputCommand = (k) => {
    const buf = [...cmdBufRef.current, k].slice(-12)
    const hit = matchCommand(buf)
    if (hit) {
      // コマンド成功：隠しキャラクターを解放して、そのまま自機にする
      setSecrets(unlockSecretSkin(hit.skin))
      saveSkin(hit.skin)
      setSkinKey(hit.skin)
      if (gameRef.current) gameRef.current.skin = SKINS[hit.skin]
      cmdBufRef.current = []
      const sk = SKINS[hit.skin]
      setCmd({
        keys: [],
        msg:
          `🐰 隠しキャラクター「${sk.name}」になった！` +
          (sk.fx1Text ? `（ステージ1：${sk.fx1Text}` : '') +
          (sk.fxText ? ` ／ ステージ2：${sk.fxText}）` : sk.fx1Text ? '）' : ''),
      })
      return
    }
    cmdBufRef.current = buf
    setCmd({ keys: buf, msg: '' })
  }
  const clearCommand = () => {
    cmdBufRef.current = []
    setCmd({ keys: [], msg: '' })
  }

  // 難易度・ステージの選択（ゲームループからも読めるように ref にも入れておく）
  const setDiff = (d) => {
    diffRef.current = d
    setDiffState(d)
  }
  const setStage = (n) => {
    stageRef.current = n
    setStageState(n)
  }

  // ゲーム開始。items・equips はステージ2に持っていくアイテムと装備
  const start = (d = diffRef.current, st = stageRef.current, items = NO_ITEMS, equips = NO_EQUIPS, perks = NO_PERKS) => {
    if (d.endless) st = 1 // エンドレスはステージ1だけ（タイトルの難易度選択は変えない）
    else setDiff(d)
    setStage(st)
    const g = createGame(d)
    g.items = { ...items }
    g.equips = { ...equips }
    g.perks = { ...perks }
    g.bombs = g.skin?.fx1?.bomb ?? 0 // まつおか毒うさぎ：ボム
    if (st === 2) startBattle(g)
    if (g.skin) {
      // 使ったキャラの使用回数（練習モードは数えない）
      const uses = addSkinUse(g.skin.key)
      setSkinUses(uses)
      // ちょうど回数に届いて解放されたキャラクター（結果画面で知らせる）
      g.usesUnlock = Object.values(SKINS).filter((s) => s.unlockUses?.skin === g.skin.key && uses[g.skin.key] === s.unlockUses.count).map((s) => s.key)
    }
    gameRef.current = g
    keysRef.current.clear()
    screenRef.current = 'playing'
    setScreen('playing')
  }

  // 同じステージをもう一度（ステージ2は同じアイテムを持って再挑戦）
  const retry = () => {
    const res = resultRef.current
    if (res.endless) start(ENDLESS, 1)
    else if (res.stage === 2) start(diffRef.current, 2, res.startItems, res.startEquips, res.startPerks)
    else start(diffRef.current, 1)
  }

  // ステージ1で集めたアイテムと装備を持ってステージ2へ
  const continueToStage2 = () => {
    const res = resultRef.current
    start(diffRef.current, 2, res.items, res.equips, res.perks)
  }

  // ステージ1クリア報酬を選ぶ（rewardPicks 個まで）
  const pickReward = (i) => {
    const res = resultRef.current
    if (!res?.rewardChoices || res.reward) return
    const key = res.rewardChoices[i]
    if (!key || res.picked.includes(key) || !REWARDS[key].can(res)) return
    const s = { items: { ...res.items }, equips: { ...res.equips }, perks: { ...res.perks } }
    const msg = REWARDS[key].apply(s, res.rewardRank)
    // 報酬で装備が強くなって条件を満たす称号もある
    const earned = checkRewardTitles({ stage: 1, skin: res.skin, equips: s.equips })
    if (earned.length) setTitles(loadTitles())
    const picked = [...res.picked, key]
    // 選んだ数が上限か、残りがもう受け取れないなら選び終わり
    const left = res.rewardChoices.filter((k) => !picked.includes(k) && REWARDS[k].can(s))
    const done = picked.length >= res.rewardPicks || left.length === 0
    const rewardMsg = res.rewardMsg ? `${res.rewardMsg}\n${msg}` : msg
    const next = { ...res, ...s, picked, reward: done, rewardMsg, newTitles: [...res.newTitles, ...earned] }
    resultRef.current = next
    setResult(next)
  }

  // ===== 練習モード =====
  const openPractice = () => {
    screenRef.current = 'practice'
    setScreen('practice')
  }
  const startPractice = (st, key) => {
    const d = diffRef.current
    const g = createGame(d)
    g.bombs = g.skin?.fx1?.bomb ?? 0
    if (st === 1) {
      const info = PRACTICE1.find((x) => x.key === key)
      g.practice = { stage: 1, key, name: info.name, hits: 0, since: 0, best: 0 }
      g.boss.phase = info.phase
      g.boss.fire = g.boss.fire2 = g.boss.fire3 = 1
      g.banner = 2
    } else startPractice2(g, key, practiceRage)
    gameRef.current = g
    keysRef.current.clear()
    screenRef.current = 'playing'
    setScreen('playing')
  }

  const startEndless = () => start(ENDLESS, 1)
  // エンドレスを終える（次のフレームで結果画面へ）
  const quitEndless = () => {
    const g = gameRef.current
    if ((g?.endless || g?.practice) && screenRef.current === 'playing') g.quitReq = true
  }

  const toTitle = () => {
    screenRef.current = 'title'
    setScreen('title')
  }

  // ゲームループ
  useEffect(() => {
    const ctx = canvasRef.current.getContext('2d')
    if (!gameRef.current) gameRef.current = createGame()
    let last = performance.now()
    let raf

    const loop = (now) => {
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      const g = gameRef.current
      if (screenRef.current === 'playing') {
        const end = g.stage === 1 ? update(g, dt, keysRef.current) : updateBattle(g, dt, keysRef.current)
        if (end && g.practice) {
          setPracticeLast({ ...g.practice, time: g.time, diff: g.diff.label })
          screenRef.current = 'practice'
          setScreen('practice')
        } else if (end) {
          const best = loadBest(g.diff, g.stage)
          const newBest = g.score > best
          if (newBest) saveBest(g.diff, g.stage, g.score)
          const newTitles = checkTitles(g, end)
          if (newTitles.length) setTitles(loadTitles())
          // ノーダメージクリア：ステージ1は残機が減らない、ステージ2はHPが一度も減らない
          const perfect =
            end === 'clear' && (g.stage === 1 ? !g.stats.missed : g.battle.minHp >= g.battle.maxHp)
          const newPerfect = perfect && !loadPerfects().has(`${g.stage}-${g.diff.key}`)
          if (newPerfect) setPerfects(savePerfect(g.stage, g.diff))
          const res = {
            newTitles,
            stage: g.stage,
            score: g.score,
            time: g.time,
            best: Math.max(best, g.score),
            newBest,
            items: { ...g.items },
            startItems: { ...(g.startItems ?? NO_ITEMS) },
            equips: { ...g.equips },
            startEquips: { ...(g.startEquips ?? NO_EQUIPS) },
            perks: { ...(g.perks ?? NO_PERKS) },
            startPerks: { ...(g.startPerks ?? NO_PERKS) },
            perfect,
            newPerfect,
            clearBonus: g.stage === 1 && end === 'clear' ? g.clearBonus : null,
            endless: g.endless,
            loop: g.loop,
            quit: !!g.quitReq,
            skin: g.skin, // 遊んだときの着せ替え（報酬のあとの称号判定用）
            usesUnlock: g.usesUnlock ?? [], // 使用回数で解放されたキャラクター
          }
          // ステージ1クリア：報酬の三択（スコアが高いほど良い報酬が出やすい）
          if (g.stage === 1 && end === 'clear') {
            res.rewardRank = rewardRank(g.score)
            res.rewardChoices = rollRewards(res, res.rewardRank)
            res.reward = false // 選び終わったら true
            res.picked = []
            res.rewardPicks = g.skin?.fx1?.rewardPicks ?? 1 // まつおこうさぎ：2つ選べる
          }
          resultRef.current = res
          screenRef.current = end
          setResult(res)
          setScreen(end)
        }
      } else {
        updateAmbient(g, dt)
      }
      if (g.stage === 2) drawBattle(ctx, g, screenRef.current)
      else draw(ctx, g, screenRef.current)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  // キーボード操作
  useEffect(() => {
    const normalize = (key) => (key.length === 1 ? key.toLowerCase() : key)
    const onDown = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault()
      const scr = screenRef.current
      if (scr === 'title') {
        if (e.key === 'Enter' || e.key === ' ') start()
        else if (e.key === 'e' || e.key === 'E') startEndless()
        // ←→ で難易度、↑↓ でステージを切り替える
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const list = Object.values(DIFFICULTIES)
          const i = list.indexOf(diffRef.current) + (e.key === 'ArrowRight' ? 1 : -1)
          setDiff(list[Math.max(0, Math.min(list.length - 1, i))])
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          setStage(e.key === 'ArrowUp' ? 1 : 2)
        } else if (e.key === 'c' || e.key === 'C') openCollection()
        else if (e.key === 'k' || e.key === 'K') openCommand()
        else if (e.key === 'p' || e.key === 'P') openPractice()
        return
      }
      if (scr === 'practice') {
        if (e.key === 'Escape') toTitle()
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const list = Object.values(DIFFICULTIES)
          const i = list.indexOf(diffRef.current) + (e.key === 'ArrowRight' ? 1 : -1)
          setDiff(list[Math.max(0, Math.min(list.length - 1, i))])
        }
        return
      }
      if (scr === 'collection') {
        if (e.key === 'Escape' || e.key === 'Enter') toTitle()
        return
      }
      if (scr === 'command') {
        const k = normalize(e.key)
        if (CMD_KEYS.includes(k)) inputCommand(k)
        else if (e.key === 'Backspace') clearCommand()
        else if (e.key === 'Escape' || e.key === 'Enter') closeCommand()
        return
      }
      if (scr !== 'playing') {
        // 結果画面：ステージ1クリア後は Enter でステージ2へ、それ以外は Enter でもう一度
        // ステージ1の後（クリアでもゲームオーバーでも）は 2 キーで拾ったものを持ってステージ2へ
        if (resultRef.current.endless) {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'r' || e.key === 'R') retry()
          else if (e.key === 'Escape') toTitle()
          return
        }
        const stage1Clear = scr === 'clear' && resultRef.current.stage === 1
        const choosing = stage1Clear && !resultRef.current.reward && resultRef.current.rewardChoices?.length
        if (choosing && ['1', '2', '3'].includes(e.key)) pickReward(Number(e.key) - 1)
        else if (e.key === 'Enter' || e.key === ' ') {
          if (choosing) return // 報酬を選ぶまではステージ2へ進まない
          if (stage1Clear) continueToStage2()
          else retry()
        } else if (e.key === '2' && resultRef.current.stage === 1 && !stage1Clear) continueToStage2()
        else if (e.key === 'r' || e.key === 'R') retry()
        else if (e.key === 'Escape') toTitle()
        return
      }
      if (e.key === 'Escape' && (gameRef.current.endless || gameRef.current.practice)) {
        quitEndless()
        return
      }
      // ステージ2はコマンド選択などのため、押した瞬間も伝える
      if (gameRef.current.stage === 2 && !e.repeat) battleKey(gameRef.current, e.key)
      keysRef.current.add(normalize(e.key))
    }
    const onUp = (e) => keysRef.current.delete(normalize(e.key))
    const onBlur = () => keysRef.current.clear()
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  // タッチ・マウスのドラッグ操作（指を動かした分だけ自機が動く）
  const onPointerDown = (e) => {
    if (screenRef.current !== 'playing') return
    const g = gameRef.current
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) * W) / rect.width
    const y = ((e.clientY - rect.top) * H) / rect.height
    if (g.stage === 2) {
      // コマンド選択などのタップ。相手のターン中だけはドラッグで移動する
      if (battlePointer(g, x, y)) return
    } else if (g.bombs > 0) {
      // ステージ1：ボム表示をタップするとボム
      const r = BOMB_RECT
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        g.bombReq = true
        return
      }
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { x: e.clientX, y: e.clientY }
  }
  const onPointerMove = (e) => {
    if (!dragRef.current || screenRef.current !== 'playing') return
    const rect = e.currentTarget.getBoundingClientRect()
    const scale = W / rect.width
    const p = gameRef.current.player
    // 重力状態のときは、重力の向きにはドラッグで動かせない（タップでジャンプ）
    const g = gameRef.current
    const gdir = g.stage === 2 && g.battle?.gravity ? g.battle.gdir : null
    if (gdir !== 'left' && gdir !== 'right')
      p.x = Math.max(10, Math.min(W - 10, p.x + (e.clientX - dragRef.current.x) * scale))
    if (gdir !== 'up' && gdir !== 'down')
      p.y = Math.max(10, Math.min(H - 10, p.y + (e.clientY - dragRef.current.y) * scale))
    dragRef.current = { x: e.clientX, y: e.clientY }
  }
  const onPointerUp = () => {
    dragRef.current = null
  }

  const stage1Clear = screen === 'clear' && result?.stage === 1
  const endlessResult = !!result?.endless
  const stage1Over = screen === 'over' && result?.stage === 1 && !endlessResult
  const stage2Lost = screen === 'over' && result?.stage === 2

  return (
    <main className="game">
      <div className="stage">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />

        {screen === 'playing' && (gameRef.current?.endless || gameRef.current?.practice) && (
          <button className="quit-btn" onClick={quitEndless} title="終了（Esc）">
            終了
          </button>
        )}

        {screen === 'title' && (
          <div className="overlay">
            <h1>Kanadooに挑戦！</h1>
            <div className="stage-select">
              {STAGES.map((s) => (
                <button
                  key={s.stage}
                  className={`stage-btn${stage === s.stage ? ' selected' : ''}`}
                  onClick={() => setStage(s.stage)}
                >
                  <span>
                    {s.label}
                    {Object.keys(DIFFICULTIES).some((k) => perfects.has(`${s.stage}-${k}`)) && (
                      <span className="perfect-mark" title="ノーダメージでクリアした">
                        {' '}
                        👑
                      </span>
                    )}
                  </span>
                  <span className="best">{s.sub}</span>
                </button>
              ))}
            </div>
            {stage === 1 ? (
              <ul className="help">
                <li>移動：矢印キー / WASD（スマホはドラッグ）</li>
                <li>低速移動：Shift ／ ショットは自動で連射</li>
                <li>中心の白い点だけが当たり判定</li>
                <li>ボスが落とすアイテム・装備は、ステージ2に持っていける</li>
                <li>装備はレア度が高いほど強い（★1〜★4）</li>
              </ul>
            ) : (
              <ul className="help">
                <li>たたかう：ゲージのまん中で止めて攻撃</li>
                <li>アイテム：HP回復や、次の攻撃をクリティカルにする</li>
                <li>相手のターン：枠の中で弾をよける</li>
                <li>ここから始めるとアイテム・装備なし</li>
              </ul>
            )}
            <div className="difficulty">
              {Object.values(DIFFICULTIES).map((d) => (
                <button
                  key={d.key}
                  className={`diff-btn ${d.key}${diff.key === d.key ? ' selected' : ''}`}
                  onClick={() => start(d)}
                  onMouseEnter={() => setDiff(d)}
                >
                  {d.label}
                  <span className="best">
                    BEST {loadBest(d, stage)}
                    {perfects.has(`${stage}-${d.key}`) && ' 👑'}
                  </span>
                </button>
              ))}
            </div>
            <p className={`diff-note ${diff.key}`}>{DIFF_NOTES[stage][diff.key]}</p>
            <button className="endless-btn" onClick={startEndless}>
              ♾ ENDLESS（E）
              <span className="best">
                HARD級から・倒すたびに強くなる ／ BEST {loadBest(ENDLESS, 1)}
              </span>
            </button>
            <p className="hint">↑↓ でステージ ／ ←→ で難易度 ／ Enter・Space で開始</p>
            <button className="secondary" onClick={openCollection}>
              🏆 称号・着せ替え（{titles.size}/{TITLES.length}）
            </button>
            <button className="secondary" onClick={openPractice}>
              🎯 攻撃の練習（P）
            </button>
            <button className="secondary" onClick={openCommand}>
              🔑 コマンド入力（K）
            </button>
          </div>
        )}

        {screen === 'practice' && (
          <div className="overlay practice">
            <h2>🎯 攻撃の練習</h2>
            <p className="sub">好きな攻撃を 何度でも。残機・HPは減らず、被弾した回数だけ数えるよ</p>
            <div className="difficulty">
              {Object.values(DIFFICULTIES).map((d) => (
                <button
                  key={d.key}
                  className={`diff-btn ${d.key}${diff.key === d.key ? ' selected' : ''}`}
                  onClick={() => setDiff(d)}
                >
                  {d.label}
                </button>
              ))}
            </div>
            {practiceLast && (
              <p className="practice-last">
                さっきの練習：{practiceLast.name}（{practiceLast.diff}）{' '}
                {practiceLast.stage === 1
                  ? `${practiceLast.time.toFixed(1)}秒 ／ 被弾 ${practiceLast.hits}回 ／ ノーミス最長 ${practiceLast.best.toFixed(1)}秒`
                  : `成功 ${practiceLast.clean}/${practiceLast.tries}回 ／ 被弾 ${practiceLast.hits}回`}
              </p>
            )}
            <h3>STAGE 1 弾幕</h3>
            <div className="practice-grid">
              {PRACTICE1.map((a) => (
                <button key={a.key} className="practice-btn" onClick={() => startPractice(1, a.key)}>
                  <span>{a.name}</span>
                  <span className="best">{a.note}</span>
                </button>
              ))}
            </div>
            <h3>STAGE 2 相手のターン</h3>
            <label className="practice-rage">
              <input type="checkbox" checked={practiceRage} onChange={(e) => setPracticeRage(e.target.checked)} />
              怒り状態（ボスのHP半分以下：別の攻撃が重なる）
            </label>
            <div className="practice-grid">
              {PRACTICE2.map((a) => (
                <button key={a.key} className="practice-btn" onClick={() => startPractice(2, a.key)}>
                  <span>{a.name}</span>
                  <span className="best">{a.note}</span>
                </button>
              ))}
            </div>
            <button onClick={toTitle}>もどる</button>
            <p className="hint">←→ で難易度 ／ 練習中は Esc・終了ボタンで ここに戻る ／ Esc でタイトルへ</p>
          </div>
        )}

        {screen === 'command' && (
          <div className="overlay command">
            <h2>🔑 コマンド入力</h2>
            <p className="sub">ステージをクリアすると 隠しコマンドが 出てくるよ</p>
            <div className="cmd-display">{cmd.keys.length ? cmd.keys.map(keyLabel).join(' ') : '　'}</div>
            {cmd.msg && <p className="cmd-msg">{cmd.msg}</p>}
            <div className="cmd-pad">
              <span />
              <button onClick={() => inputCommand('ArrowUp')}>↑</button>
              <span />
              <button onClick={() => inputCommand('ArrowLeft')}>←</button>
              <button className="cmd-z" onClick={() => inputCommand('z')}>
                Z
              </button>
              <button onClick={() => inputCommand('ArrowRight')}>→</button>
              <span />
              <button onClick={() => inputCommand('ArrowDown')}>↓</button>
              <span />
            </div>
            <div className="cmd-found">
              {SECRETS.map((s) => (
                <span key={s.skin} className={secrets.has(s.skin) ? 'got' : ''}>
                  {secrets.has(s.skin) ? SKINS[s.skin].name : '？？？'}
                </span>
              ))}
            </div>
            <button className="secondary" onClick={clearCommand}>
              入力を消す
            </button>
            <button onClick={closeCommand}>もどる</button>
            <p className="hint">↑↓←→ と Z で入力 ／ Backspace で消す ／ Esc でもどる</p>
          </div>
        )}

        {screen === 'collection' && (
          <div className="overlay collection">
            <h2>着せ替え</h2>
            <div className="skin-grid">
              {Object.values(SKINS).map((skin) => {
                const unlocked = skinUnlocked(skin.key, titles)
                if (skin.unreleased && !unlocked) return null
                const title = TITLES.find((t) => t.skin === skin.key)
                const secret = SECRETS.find((s) => s.skin === skin.key)
                const uu = skin.unlockUses
                const how = uu
                  ? `${SKINS[uu.skin].name}を ${uu.count}回 使うと解放（いま ${skinUses[uu.skin] ?? 0}回）`
                  : title
                  ? `称号「${title.name}」で解放`
                  : secret
                    ? `ステージ${secret.stage}を ${DIFFICULTIES[secret.diff].label} でクリアすると出る隠しコマンドで解放`
                    : ''
                return (
                  <button
                    key={skin.key}
                    className={`skin-card${skinKey === skin.key ? ' selected' : ''}${unlocked ? '' : ' locked'}`}
                    onClick={() => chooseSkin(skin.key)}
                    title={unlocked ? skin.name : how}
                  >
                    <SkinPreview skin={skin} locked={!unlocked} />
                    <span className="skin-name" style={{ color: TIER_COLORS[skin.tier] ?? '#ffffff' }}>
                      {unlocked ? skin.name : '？？？'}
                    </span>
                    <span className="skin-stars">{skin.secret || skin.unlockUses ? '隠し' : skin.tier ? '★'.repeat(skin.tier) : 'はじめから'}</span>
                    <span className="skin-rate">スコア×{SKIN_SCORE[skin.tier ?? 0]}</span>
                    {unlocked && <span className="skin-uses">使用 {skinUses[skin.key] ?? 0}回</span>}
                    {unlocked && skin.fx1Text && <span className="skin-fx">ST1：{skin.fx1Text}</span>}
                    {unlocked && skin.fxText && <span className="skin-fx">ST2：{skin.fxText}</span>}
                  </button>
                )
              })}
            </div>
            <h2>
              称号（{titles.size}/{TITLES.length}）
            </h2>
            <ul className="title-list">
              {TITLES.map((t) => {
                const got = titles.has(t.key)
                return (
                  <li key={t.key} className={got ? 'got' : ''}>
                    <span className="title-stars" style={{ color: TIER_COLORS[t.tier] }}>
                      {'★'.repeat(t.tier)}
                    </span>
                    <span className="title-name">{got ? `「${t.name}」` : '？？？'}</span>
                    <span className="title-cond">
                      {t.cond}
                      {t.skin && ` → ${SKINS[t.skin].name}`}
                    </span>
                  </li>
                )
              })}
            </ul>
            <button onClick={toTitle}>もどる</button>
            <p className="hint">Esc でもどる</p>
          </div>
        )}

        {(screen === 'over' || screen === 'clear') && result && (
          <div className="overlay">
            <h1>{endlessResult ? (result.quit ? 'ENDLESS 終了' : 'GAME OVER') : screen === 'clear' ? `STAGE ${result.stage} CLEAR!` : 'GAME OVER'}</h1>
            {endlessResult ? (
              <p className="diff-tag endless">ENDLESS ／ LOOP {result.loop} まで到達</p>
            ) : (
              <p className={`diff-tag ${diff.key}`}>
                STAGE {result.stage} ／ {diff.label}
              </p>
            )}
            <p className="score">SCORE {result.score}</p>
            <p className="sub">
              {result.time.toFixed(1)} 秒 ／ BEST {result.best}
              {result.newBest && ' 🎉 新記録！'}
            </p>
            {result.clearBonus && (
              <p className="bonus">
                残機ボーナス ♥×{result.clearBonus.lives} ＝ +{result.clearBonus.life.toLocaleString()}
                {result.clearBonus.time > 0 && ` ／ タイムボーナス +${result.clearBonus.time.toLocaleString()}`}
              </p>
            )}
            {screen === 'clear' &&
              (() => {
                const s = secretFor(result.stage, diff.key)
                if (!s) return null
                return (
                  <div className="secret-cmd">
                    <strong>🔑 隠しコマンド出現！</strong>
                    <span className="cmd-keys">{commandText(s.keys)}</span>
                    <button className="secondary" onClick={openCommand}>
                      {secrets.has(s.skin) ? `入力する（${SKINS[s.skin].name} 解放ずみ）` : 'コマンドを入力する'}
                    </button>
                  </div>
                )
              })()}
            {result.perfect && (
              <p className="perfect-badge">
                👑 ノーダメージクリア！{result.newPerfect && <span className="new"> NEW</span>}
              </p>
            )}

            {result.usesUnlock?.length > 0 && (
              <div className="new-titles">
                {result.usesUnlock.map((k) => (
                  <p key={k}>
                    🐰 {SKINS[SKINS[k].unlockUses.skin].name}を {SKINS[k].unlockUses.count}回 使った！
                    <span className="unlock"> → 隠しキャラクター「{SKINS[k].name}」解放！</span>
                  </p>
                ))}
                <button className="secondary" onClick={openCollection}>
                  着せ替える
                </button>
              </div>
            )}

            {result.newTitles.length > 0 && (
              <div className="new-titles">
                <strong>🏆 称号獲得！</strong>
                {result.newTitles.map((t) => (
                  <p key={t.key}>
                    <span style={{ color: TIER_COLORS[t.tier] }}>{'★'.repeat(t.tier)}</span>「{t.name}」
                    {t.skin && (
                      <span className="unlock">
                        → スキン「{SKINS[t.skin].name}」解放！
                      </span>
                    )}
                  </p>
                ))}
                <button className="secondary" onClick={openCollection}>
                  着せ替える
                </button>
              </div>
            )}

            {(() => {
              // 次のスコア称号まであと何点か（スコアでスキンが手に入る）
              const next = nextScoreTitle(titles)
              if (!next) return null
              return (
                <p className="score-goal">
                  スコア {next.score.toLocaleString()} 点で スキン「
                  <span style={{ color: TIER_COLORS[next.tier] }}>{SKINS[next.skin].name}</span>」（あと{' '}
                  {Math.max(0, next.score - result.score).toLocaleString()} 点）
                </p>
              )
            })()}

            {stage2Lost && (
              <div className="tip">
                <strong>💡 ヒント</strong>
                <p>ステージ1でアイテムを獲得しよう！</p>
                <p className="tip-sub">
                  ボスに弾を当てるとアイテムや装備を落とすことがある。剣はこうげき、よろいは最大HPが上がり、レア度が高いほど強い。ステージ1をクリアすると、拾ったものを持ってステージ2に挑めるよ。
                </p>
              </div>
            )}

            {stage1Over && <p className="sub">拾ったアイテム・装備は ステージ2に持っていけるよ</p>}
            {stage1Clear && result.rewardChoices?.length > 0 && (
              <div className="rewards">
                <strong>
                  🎁 クリア報酬を {result.rewardPicks}つ 選ぼう
                  {!result.reward && result.rewardPicks > 1 && `（あと ${result.rewardPicks - result.picked.length}つ）`}
                </strong>
                <p className="reward-rank">
                  報酬ランク{' '}
                  <span style={{ color: result.rewardRank.color }}>{result.rewardRank.label}</span>
                  {(() => {
                    const nx = nextRank(result.score)
                    return nx
                      ? `（スコア ${nx.min.toLocaleString()} で ${nx.label}。高いほど良い報酬が出やすい）`
                      : '（最高ランク！ スーパーレアが必ず1つ出る）'
                  })()}
                </p>
                {result.rewardChoices.map((key, i) => {
                  const r = REWARDS[key]
                  const tier = REWARD_TIERS[r.tier]
                  const chosen = result.picked.includes(key)
                  const blocked = !chosen && (result.reward || !r.can(result))
                  return (
                    <button
                      key={key}
                      className={`reward${chosen ? ' chosen' : ''}`}
                      style={{ borderColor: tier.color }}
                      disabled={blocked}
                      onClick={() => pickReward(i)}
                    >
                      <span className="reward-name" style={{ color: tier.color }}>
                        {i + 1}. {r.name}
                      </span>
                      <span className="reward-desc">{!chosen && !result.reward && !r.can(result) ? 'もう受け取れない' : r.desc}</span>
                    </button>
                  )
                })}
                {result.rewardMsg && (
                  <p className="reward-msg" style={{ whiteSpace: 'pre-line' }}>
                    {result.rewardMsg}
                  </p>
                )}
              </div>
            )}
            {(stage1Clear || stage1Over) && (
              <div className="item-summary">
                {Object.values(ITEMS).map((item) => (
                  <span key={item.key}>
                    {item.name} ×{result.items[item.key] ?? 0}
                  </span>
                ))}
              </div>
            )}
            {(stage1Clear || stage1Over) && (
              <div className="equip-summary">
                {['weapon', 'armor'].map((slot) => {
                  const key = result.equips[slot]
                  if (!key) return <span key={slot}>{slot === 'weapon' ? '武器なし' : '防具なし'}</span>
                  const e = EQUIPS[key]
                  return (
                    <span key={slot} style={{ color: RARITIES[e.rarity].color }}>
                      {'★'.repeat(equipStars(key))} {e.name}
                      {equipCount(result.equips, slot) > 1 && ` ×${equipCount(result.equips, slot)}`}（{equipEffect(key)}）
                    </span>
                  )
                })}
              </div>
            )}
            {stage1Clear && perkSummary(result.perks).length > 0 && (
              <div className="perk-summary">{perkSummary(result.perks).join(' ／ ')}</div>
            )}
            {stage1Clear && (
              <button onClick={continueToStage2} disabled={!!result.rewardChoices?.length && !result.reward}>
                {result.rewardChoices?.length && !result.reward ? '報酬を選んでね' : 'この装備でステージ2へ'}
              </button>
            )}
            <button className={stage1Clear ? 'secondary' : undefined} onClick={retry}>
              もう一度
            </button>
            {stage1Over && (
              <button className="secondary" onClick={continueToStage2}>
                拾ったものを持ってステージ2へ
              </button>
            )}
            {stage2Lost && !endlessResult && (
              <button className="secondary" onClick={() => start(diffRef.current, 1)}>
                ステージ1でアイテムを集める
              </button>
            )}
            <button className="secondary" onClick={toTitle}>
              タイトルへ
            </button>
            <p className="hint">
              {endlessResult
                ? 'Enter・R でもう一度 ／ Esc でタイトルへ'
                : stage1Clear
                ? result.rewardChoices?.length && !result.reward
                  ? '1・2・3 で報酬を選ぶ ／ R でもう一度 ／ Esc でタイトルへ'
                  : 'Enter でステージ2へ ／ R でもう一度 ／ Esc でタイトルへ'
                : stage1Over
                  ? 'Enter・R でもう一度 ／ 2 でステージ2へ ／ Esc でタイトルへ'
                  : 'Enter・R でもう一度 ／ Esc でタイトルへ'}
            </p>
          </div>
        )}
      </div>
    </main>
  )
}
