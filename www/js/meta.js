/* Görevler, mağaza ve kalıcı kayıt (localStorage). Sunucu gerekmez. */

const SAVE_KEY = 'cephe-save-v1';

export const MISSIONS = [
  {
    id: 'm1', name: 'KIRIK HAT', diff: 'NORMAL', reward: 150, env: 'day',
    desc: 'Gündüz. Meydanı temizle, köprüyü ele geçir.',
    type: 'capture',
    mods: { squareExtra: 0, bridgeExtra: 0, accuracy: 1, heavy: 0 },
  },
  {
    id: 'm2', name: 'ÇELİK YAĞMUR', diff: 'ZOR', reward: 250, env: 'storm',
    desc: 'Fırtına ve yağmur. Tüm düşman birliklerini bozguna uğrat.',
    type: 'eliminate',
    mods: { squareExtra: 2, bridgeExtra: 2, accuracy: 1.15, heavy: 0 },
  },
  {
    id: 'm3', name: 'SON HAT', diff: 'UZMAN', reward: 350, env: 'dusk',
    desc: 'Gün batarken köprüyü 90 saniye savun.',
    type: 'defend',
    mods: { squareExtra: 0, bridgeExtra: 3, accuracy: 1.25, heavy: 1 },
  },
  {
    id: 'm4', name: 'GECE BASKINI', diff: 'UZMAN', reward: 450, env: 'night',
    desc: 'Ay ışığında zırhlı askerlere karşı tüm hattı temizle.',
    type: 'eliminate',
    mods: { squareExtra: 3, bridgeExtra: 3, accuracy: 1.3, heavy: 2 },
  },
  {
    id: 'm5', name: 'SİSLİ ŞAFAK', diff: 'ÇOK ZOR', reward: 600, env: 'dawn',
    desc: 'Sis içinde meydanı ve köprüyü al. Zırhlı birlikler var.',
    type: 'capture',
    mods: { squareExtra: 2, bridgeExtra: 3, accuracy: 1.35, heavy: 3 },
  },
];

export const SHOP = [
  { id: 'dmg', kind: 'upgrade', name: 'HASAR YÜKSELTMESİ', desc: 'Her seviye +%10 hasar', max: 5, prices: [100, 150, 220, 300, 400] },
  { id: 'hp', kind: 'upgrade', name: 'VÜCUT ZIRHI', desc: 'Her seviye +15 can', max: 4, prices: [120, 180, 260, 360] },
  { id: 'mag', kind: 'upgrade', name: 'GENİŞ ŞARJÖR', desc: 'Her seviye +5 mermi', max: 4, prices: [90, 140, 200, 280] },
  { id: 'nade', kind: 'upgrade', name: 'BOMBA YELEĞİ', desc: 'Her seviye +1 el bombası', max: 3, prices: [150, 250, 400] },
  { id: 'smg', kind: 'weapon', name: 'ARI-9', desc: 'Hızlı makineli tabanca', price: 250 },
  { id: 'shotgun', kind: 'weapon', name: 'KIRICI-6', desc: 'Yakın mesafe pompalı', price: 300 },
  { id: 'lmg', kind: 'weapon', name: 'BORAN-M', desc: 'Hafif makineli: 75 mermi, baskı ateşi', price: 400 },
  { id: 'dmr', kind: 'weapon', name: 'KARTAL-X', desc: 'Dürbünlü nişancı tüfeği: tek kafa atışı', price: 450 },
  { id: 'camo-desert', kind: 'cosmetic', name: 'ÇÖL KAMUFLAJI', desc: 'Kum rengi üniforma', price: 180 },
  { id: 'camo-night', kind: 'cosmetic', name: 'GECE OPERASYONU', desc: 'Koyu mavi üniforma', price: 220 },
  { id: 'camo-forest', kind: 'cosmetic', name: 'ORMAN DESENİ', desc: 'Koyu yeşil üniforma', price: 200 },
];

export function loadSave() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch { /* bozuk kayıt */ }
  return {
    points: data?.points ?? 0,
    levels: { dmg: 0, hp: 0, mag: 0, nade: 0, ...(data?.levels || {}) },
    owned: { rifle: true, ...(data?.owned || {}) },
    cosmetics: { ...(data?.cosmetics || {}) },
    missionsDone: { ...(data?.missionsDone || {}) },
    selectedMission: data?.selectedMission || 'm1',
  };
}

export function persistSave(save) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* gizli mod */ }
}
