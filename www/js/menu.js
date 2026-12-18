/* Menü, görev seçimi ve mağaza arayüzü (DOM). Oyun motorundan bağımsız. */

export function renderMissions(container, { missions, selectedId, missionsDone, onSelect }) {
  container.innerHTML = missions.map(m => `
    <button class="mission-card ${m.id === selectedId ? 'sel' : ''}" data-id="${m.id}">
      <span class="m-name">${m.name}</span>
      <span class="m-diff">${m.diff}</span>
      <span class="m-desc">${m.desc}</span>
      <span class="m-reward">+${m.reward} puan${missionsDone[m.id] ? ' · TAMAMLANDI' : ''}</span>
    </button>`).join('');
  container.querySelectorAll('.mission-card').forEach(b =>
    b.addEventListener('click', () => onSelect(b.dataset.id)));
}

export function shopItemState(item, save) {
  let level = 0;
  let price = item.price || 0;
  let owned = false;
  let maxed = false;
  if (item.kind === 'upgrade') {
    level = save.levels[item.id] || 0;
    maxed = level >= item.max;
    price = item.prices[Math.min(level, item.prices.length - 1)];
  } else if (item.kind === 'weapon') {
    owned = !!save.owned[item.id];
  } else {
    owned = !!save.cosmetics[item.id];
  }
  return { level, price, owned, maxed, canBuy: !owned && !maxed && save.points >= price };
}

export function renderShop(grid, { shop, save, onBuy }) {
  grid.innerHTML = shop.map(item => {
    const { level, price, owned, maxed, canBuy } = shopItemState(item, save);
    return `<div class="shop-card">
      <div class="shop-name">${item.name}</div>
      <div class="shop-desc">${item.desc}</div>
      ${item.kind === 'upgrade' ? `<div class="shop-levels">${'■'.repeat(level)}${'□'.repeat(item.max - level)}</div>` : ''}
      <button class="shop-buy" data-id="${item.id}" ${canBuy ? '' : 'disabled'}>${owned ? 'SAHİPSİN' : maxed ? 'MAKS SEVİYE' : price + ' PUAN'}</button>
    </div>`;
  }).join('');
  grid.querySelectorAll('.shop-buy').forEach(b =>
    b.addEventListener('click', () => onBuy(b.dataset.id)));
}

/* Satın alma: başarılıysa true döner ve save'i günceller. */
export function buyShopItem(shop, save, id) {
  const item = shop.find(i => i.id === id);
  if (!item) return false;
  if (item.kind === 'upgrade') {
    const level = save.levels[id] || 0;
    if (level >= item.max) return false;
    const price = item.prices[Math.min(level, item.prices.length - 1)];
    if (save.points < price) return false;
    save.points -= price;
    save.levels[id] = level + 1;
    return true;
  }
  const owned = item.kind === 'weapon' ? save.owned[id] : save.cosmetics[id];
  if (owned || save.points < item.price) return false;
  save.points -= item.price;
  if (item.kind === 'weapon') save.owned[id] = true;
  else save.cosmetics[id] = true;
  return true;
}
