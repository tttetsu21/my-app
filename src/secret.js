// ===== 隠しキャラクター（隠しコマンドで手に入るスキン） =====
// 各ステージ・難易度をクリアすると結果画面にコマンドが出る。
// 「コマンド入力」画面でそのコマンドを入力すると、自機がそのキャラクターになる
// （コマンドを知っていれば、いつ入力してもOK）

const SECRET_KEY = 'kanadoo-secret-skins'

// keys：入力するキー（↑↓←→ と Z）
export const SECRETS = [
  // 並び順：ステージ1 EASY → ステージ2 EASY → ステージ1 NORMAL → ステージ2 NORMAL → ステージ1 HARD → ステージ2 HARD
  { skin: 'usagiCyan', stage: 1, diff: 'easy', keys: ['ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'z'] },
  { skin: 'usagiGreen', stage: 2, diff: 'easy', keys: ['ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'z'] },
  { skin: 'usagiPink', stage: 1, diff: 'normal', keys: ['ArrowUp', 'ArrowDown', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'z'] },
  { skin: 'usagiPurple', stage: 2, diff: 'normal', keys: ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'z'] },
  { skin: 'usagiGold', stage: 1, diff: 'hard', keys: ['ArrowUp', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'z'] },
  // いちばん難しいモード（ステージ2・ハード）をクリアしたときのキャラクター
  {
    skin: 'usagiMacho',
    stage: 2,
    diff: 'hard',
    keys: ['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'z'],
  },
]

export const CMD_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'z']
const ARROWS = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', z: 'Z' }

export function keyLabel(k) {
  return ARROWS[k] ?? k
}

export function commandText(keys) {
  return keys.map(keyLabel).join(' ')
}

// そのステージ・難易度をクリアしたときに見せる隠しコマンド
export function secretFor(stage, diffKey) {
  return SECRETS.find((s) => s.stage === stage && s.diff === diffKey) ?? null
}

// 入力の最後が、どれかのコマンドと一致したらそれを返す（長いコマンドを優先）
export function matchCommand(buffer) {
  return [...SECRETS].sort((x, y) => y.keys.length - x.keys.length).find((s) => s.keys.length <= buffer.length && s.keys.every((k, i) => buffer[buffer.length - s.keys.length + i] === k)) ?? null
}

export function loadSecretSkins() {
  try {
    const list = JSON.parse(localStorage.getItem(SECRET_KEY) ?? '[]')
    return new Set(Array.isArray(list) ? list : [])
  } catch {
    return new Set()
  }
}

export function unlockSecretSkin(skin) {
  const set = loadSecretSkins()
  set.add(skin)
  try {
    localStorage.setItem(SECRET_KEY, JSON.stringify([...set]))
  } catch {
    /* 保存できなくてもゲームは続ける */
  }
  return set
}
