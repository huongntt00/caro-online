(function (root) {
  const STORAGE_KEY = 'congtua_egg_save_v1';

  const EGG_TYPES = [
    {
      id: 'basic',
      name: 'Trứng Thường',
      emoji: '🥚',
      tapCost: 10,
      taps: 14,
      desc: '10 Xu/lần chạm — cơ hội ra Thường & Hiếm.',
      weights: { common: 72, rare: 23, epic: 4.5, legendary: 0.5 },
    },
    {
      id: 'forest',
      name: 'Trứng Rừng Xanh',
      emoji: '🟢',
      tapCost: 500,
      taps: 20,
      desc: '500 Xu/lần chạm — tỷ lệ cao ra thú Hiếm & Sử Thi.',
      weights: { common: 30, rare: 48, epic: 19, legendary: 3 },
    },
    {
      id: 'royal',
      name: 'Trứng Hoàng Gia',
      emoji: '👑',
      tapCost: 1500,
      taps: 28,
      desc: '1.500 Xu/lần chạm — dễ ra Sử Thi & Huyền Thoại.',
      weights: { common: 5, rare: 35, epic: 44, legendary: 16 },
    },
    {
      id: 'mythic',
      name: 'Trứng Thần Thoại',
      emoji: '✨',
      tapCost: 10000,
      taps: 36,
      desc: '10.000 Xu/lần chạm — 100% ra Sử Thi trở lên!',
      weights: { common: 0, rare: 0, epic: 55, legendary: 45 },
    },
  ];

  const PET_CATALOG = [
    // Common
    { id: 'chick', name: 'Gà Con', title: 'GàConChạyBộ', emoji: '🐣', rarity: 'common', cps: 1 },
    { id: 'puppy', name: 'Cún Con', title: 'CúnConNgáoNgơ', emoji: '🐶', rarity: 'common', cps: 1 },
    { id: 'kitten', name: 'Mèo Mướp', title: 'MèoMướpBéoTròn', emoji: '🐱', rarity: 'common', cps: 1 },
    { id: 'piggy', name: 'Heo Hồng', title: 'HeoHồngMấtPhanh', emoji: '🐷', rarity: 'common', cps: 2 },
    { id: 'bunny', name: 'Thỏ Trắng', title: 'ThỏTrắngSiêuTốc', emoji: '🐰', rarity: 'common', cps: 2 },
    { id: 'ducky', name: 'Vịt Vàng', title: 'VịtVàngBơiNgửa', emoji: '🦆', rarity: 'common', cps: 2 },
    // Rare
    { id: 'fox', name: 'Cáo Lửa', title: 'CáoLửaTinhNghịch', emoji: '🦊', rarity: 'rare', cps: 5 },
    { id: 'panda', name: 'Gấu Trúc', title: 'GấuTrúcLườiBiếng', emoji: '🐼', rarity: 'rare', cps: 5 },
    { id: 'owl', name: 'Cú Mèo', title: 'CúMèoThứcĐêm', emoji: '🦉', rarity: 'rare', cps: 6 },
    { id: 'penguin', name: 'Cánh Cụt', title: 'CánhCụtLạnhLùng', emoji: '🐧', rarity: 'rare', cps: 6 },
    { id: 'raccoon', name: 'Gấu Mèo', title: 'GấuMèoTrộmVặt', emoji: '🦝', rarity: 'rare', cps: 7 },
    { id: 'frogking', name: 'Ếch Xanh', title: 'ẾchVươngMiện', emoji: '🐸', rarity: 'rare', cps: 7 },
    // Epic (can roam background!)
    { id: 'lion', name: 'Sư Tử Vàng', title: 'SưTửVàngUyNghi', emoji: '🦁', rarity: 'epic', cps: 16 },
    { id: 'tiger', name: 'Hổ Bạch', title: 'HổBạchVương', emoji: '🐯', rarity: 'epic', cps: 18 },
    { id: 'unicorn', name: 'Kỳ Lân', title: 'KỳLânCầuVồng', emoji: '🦄', rarity: 'epic', cps: 22 },
    { id: 'shark', name: 'Cá Mập Bạc', title: 'CáMậpBạcBiểnSâu', emoji: '🦈', rarity: 'epic', cps: 20 },
    // Legendary (golden glow + global announcement + roam background!)
    { id: 'dragon', name: 'Rồng Lửa', title: 'RồngLửaTốiThượng', emoji: '🐉', rarity: 'legendary', cps: 55 },
    { id: 'phoenix', name: 'Phượng Hoàng', title: 'PhượngHoàngLửa', emoji: '🦚', rarity: 'legendary', cps: 60 },
    { id: 'trex', name: 'Khủng Long Vàng', title: 'KhủngLongHoàngKim', emoji: '🦖', rarity: 'legendary', cps: 65 },
    { id: 'crown_cat', name: 'Mèo Hoàng Đế', title: 'MèoHoàngĐế', emoji: '🐈', rarity: 'legendary', cps: 75 },
  ];

  const RARITY_META = {
    common: { label: 'Thường', cls: 'rar-common' },
    rare: { label: 'Hiếm', cls: 'rar-rare' },
    epic: { label: 'Sử Thi', cls: 'rar-epic' },
    legendary: { label: 'Huyền Thoại', cls: 'rar-legendary' },
  };

  function getLocalDateKey(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  let save = {
    coins: 1000,
    tapLevel: 1,
    luckLevel: 1,
    totalHatched: 0,
    selectedEggId: 'basic',
    currentProgress: 0,
    collection: {}, // petId -> count
    equippedPetId: null, // epic or legendary pet roaming background
    lastRewardDate: getLocalDateKey(),
    redeemedCodes: [],
  };

  let socketRef = null;
  let toastFn = () => {};

  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        save = {
          ...save,
          ...parsed,
          coins: Math.floor(Number(parsed.coins ?? save.coins)),
          collection: parsed.collection || {},
          lastRewardDate: parsed.lastRewardDate || getLocalDateKey(),
          redeemedCodes: Array.isArray(parsed.redeemedCodes) ? parsed.redeemedCodes : [],
        };
      }
    } catch (_e) {}
  }

  function persistSave(skipCloudSync = false) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
    } catch (_e) {}
    if (!skipCloudSync && socketRef && socketRef.connected) {
      socketRef.emit('syncEggData', save);
    }
  }

  function getSaveData() {
    return { ...save };
  }

  function loadFromAccount(cloudData) {
    if (!cloudData || typeof cloudData !== 'object') return;
    save = {
      ...save,
      ...cloudData,
      coins: Math.floor(Number(cloudData.coins ?? save.coins)),
      collection: cloudData.collection || {},
      lastRewardDate: cloudData.lastRewardDate || getLocalDateKey(),
      redeemedCodes: Array.isArray(cloudData.redeemedCodes) ? cloudData.redeemedCodes : [],
    };
    persistSave(true);
    renderAll();
    syncEquippedToServer();
  }

  function getEggById(id) {
    return EGG_TYPES.find((e) => e.id === id) || EGG_TYPES[0];
  }

  function getPetById(id) {
    return PET_CATALOG.find((p) => p.id === id) || null;
  }

  function getTapPower() {
    return 1 + (save.tapLevel - 1) * 1;
  }

  function getTapUpgradeCost() {
    return Math.floor(60 * Math.pow(1.65, save.tapLevel - 1));
  }

  function getLuckUpgradeCost() {
    return Math.floor(100 * Math.pow(1.75, save.luckLevel - 1));
  }

  function getCoinsPerDay() {
    let total = 0;
    for (const [petId, count] of Object.entries(save.collection)) {
      const p = getPetById(petId);
      if (p && count > 0) {
        total += p.cps * Math.min(count, 5);
      }
    }
    return total;
  }

  function checkDailyReward() {
    const today = getLocalDateKey();
    if (!save.lastRewardDate) {
      save.lastRewardDate = today;
      persistSave();
      return;
    }
    if (today > save.lastRewardDate) {
      const prevMs = new Date(`${save.lastRewardDate}T00:00:00`).getTime();
      const todayMs = new Date(`${today}T00:00:00`).getTime();
      const daysPassed = Math.max(1, Math.min(7, Math.round((todayMs - prevMs) / 86400000)));
      const cpd = getCoinsPerDay();
      save.lastRewardDate = today;
      if (cpd > 0) {
        const reward = cpd * daysPassed;
        save.coins += reward;
        persistSave();
        renderAll();
        toastFn(`Chào ngày mới! Thú cưng tặng bạn +${reward.toLocaleString('vi-VN')} Xu!`);
      } else {
        persistSave();
      }
    }
  }

  function rollPet(egg) {
    const luckBoost = (save.luckLevel - 1) * 0.14;
    const w = {
      common: Math.max(0, egg.weights.common * Math.max(0.25, 1 - luckBoost * 0.6)),
      rare: egg.weights.rare,
      epic: egg.weights.epic * (1 + luckBoost),
      legendary: egg.weights.legendary * (1 + luckBoost * 1.4),
    };
    const sum = w.common + w.rare + w.epic + w.legendary;
    let r = Math.random() * sum;
    let chosenRarity = 'common';
    for (const key of ['legendary', 'epic', 'rare', 'common']) {
      if (r < w[key]) {
        chosenRarity = key;
        break;
      }
      r -= w[key];
    }
    const pool = PET_CATALOG.filter((p) => p.rarity === chosenRarity);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // DOM elements (populated on init)
  let dom = {};

  function renderAll() {
    if (!dom.coinsEl) return;
    const egg = getEggById(save.selectedEggId);
    const pct = Math.min(100, Math.round((save.currentProgress / egg.taps) * 100));

    const coinText = Math.floor(save.coins).toLocaleString('vi-VN');
    dom.coinsEl.textContent = coinText;
    if (dom.topbarCoinsEl) dom.topbarCoinsEl.textContent = coinText;
    dom.cpsEl.textContent = `+${getCoinsPerDay()} Xu/ngày`;
    dom.hatchedCountEl.textContent = String(save.totalHatched);

    dom.activeEggEmoji.textContent = egg.emoji;
    dom.activeEggName.textContent = egg.name;
    dom.activeEggCost.textContent = `${egg.tapCost.toLocaleString('vi-VN')} Xu/chạm`;
    dom.progressFill.style.width = `${pct}%`;
    dom.progressText.textContent = `${Math.min(save.currentProgress, egg.taps)} / ${egg.taps} chạm`;

    // Crack stage visual
    dom.eggBtn.classList.toggle('crack-1', pct >= 35 && pct < 70);
    dom.eggBtn.classList.toggle('crack-2', pct >= 70);

    // Egg selector cards
    dom.eggShop.innerHTML = '';
    EGG_TYPES.forEach((e) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `egg-choice${e.id === save.selectedEggId ? ' active' : ''}`;
      btn.innerHTML = `
        <span class="egg-choice-emoji">${e.emoji}</span>
        <span class="egg-choice-info">
          <strong>${e.name}</strong>
          <span class="muted small">${e.tapCost.toLocaleString('vi-VN')} Xu/chạm · ${e.taps} chạm</span>
        </span>
      `;
      btn.addEventListener('click', () => {
        if (save.selectedEggId !== e.id) {
          save.selectedEggId = e.id;
          save.currentProgress = 0;
          persistSave();
          renderAll();
        }
      });
      dom.eggShop.appendChild(btn);
    });

    // Upgrades
    const tapCost = getTapUpgradeCost();
    dom.tapLvText.textContent = `Cấp ${save.tapLevel} (${getTapPower()} lực/chạm)`;
    dom.btnUpgradeTap.textContent = `Nâng cấp (${tapCost} Xu)`;
    dom.btnUpgradeTap.disabled = save.coins < tapCost;

    const luckCost = getLuckUpgradeCost();
    const luckPct = (save.luckLevel - 1) * 14;
    dom.luckLvText.textContent = `Cấp ${save.luckLevel} (+${luckPct}% tỷ lệ thú hiếm)`;
    dom.btnUpgradeLuck.textContent = `Nâng cấp (${luckCost} Xu)`;
    dom.btnUpgradeLuck.disabled = save.coins < luckCost;

    // Collection grid
    dom.petGrid.innerHTML = '';
    const ownedUnique = Object.keys(save.collection).filter((k) => save.collection[k] > 0).length;
    dom.collectionCountEl.textContent = `${ownedUnique}/${PET_CATALOG.length} loài`;

    PET_CATALOG.forEach((p) => {
      const count = save.collection[p.id] || 0;
      const owned = count > 0;
      const canRoam = owned && (p.rarity === 'epic' || p.rarity === 'legendary');
      const isEquipped = save.equippedPetId === p.id;
      const meta = RARITY_META[p.rarity];

      const card = document.createElement('div');
      card.className = `pet-card ${meta.cls}${owned ? ' owned' : ' locked'}${isEquipped ? ' equipped' : ''}`;
      card.innerHTML = `
        <div class="pet-card-top">
          <span class="rarity-pill ${meta.cls}">${meta.label}</span>
          ${owned ? `<span class="mono small">×${count}</span>` : ''}
        </div>
        <div class="pet-card-emoji">${owned ? p.emoji : '❓'}</div>
        <div class="pet-card-name">${owned ? p.name : 'Chưa mở khóa'}</div>
        <div class="pet-card-cps muted">${owned ? `+${p.cps} Xu/ngày` : '???'}</div>
        ${
          canRoam
            ? `<button type="button" class="btn btn-sm ${isEquipped ? 'btn-primary' : 'btn-outline'} pet-equip-btn">${
                isEquipped ? 'Đang chạy nền' : 'Cho chạy nền'
              }</button>`
            : ''
        }
      `;
      if (canRoam) {
        card.querySelector('.pet-equip-btn').addEventListener('click', () => {
          save.equippedPetId = isEquipped ? null : p.id;
          persistSave();
          syncEquippedToServer();
          renderAll();
        });
      }
      dom.petGrid.appendChild(card);
    });
  }

  function syncEquippedToServer() {
    if (!socketRef || !socketRef.connected) return;
    const pet = save.equippedPetId ? getPetById(save.equippedPetId) : null;
    if (pet && (pet.rarity === 'epic' || pet.rarity === 'legendary')) {
      socketRef.emit('equipRarePet', {
        emoji: pet.emoji,
        name: pet.name,
        rarity: pet.rarity,
      });
    } else {
      socketRef.emit('equipRarePet', null);
    }
  }

  function handleEggTap() {
    const egg = getEggById(save.selectedEggId);

    // Deduct per-tap cost
    if (save.coins < egg.tapCost) {
      toastFn(
        `Không đủ Xu! Cần ${egg.tapCost.toLocaleString('vi-VN')} Xu/lần chạm để ấp ${egg.name}.`
      );
      return;
    }
    save.coins -= egg.tapCost;
    save.currentProgress += getTapPower();

    // Shake animation
    dom.eggBtn.classList.remove('egg-shake');
    void dom.eggBtn.offsetWidth;
    dom.eggBtn.classList.add('egg-shake');
    if (root.CaroAudio) root.CaroAudio.playStone(true);

    if (save.currentProgress >= egg.taps) {
      // HATCH!
      save.currentProgress = 0;
      save.totalHatched += 1;
      const pet = rollPet(egg);
      save.collection[pet.id] = (save.collection[pet.id] || 0) + 1;

      const meta = RARITY_META[pet.rarity];
      dom.hatchResultBox.className = `hatch-result ${meta.cls}`;
      dom.hatchResultBox.innerHTML = `
        <span class="hatch-result-emoji">${pet.emoji}</span>
        <div>
          <strong>Nở ra ${pet.name} (${pet.title})!</strong>
          <span class="rarity-pill ${meta.cls}">${meta.label}</span>
          <div class="muted small">${
            pet.rarity === 'epic' || pet.rarity === 'legendary'
              ? 'Tên & linh thú của bạn đã biến hình thành thú hiếm và chạy chung ở background!'
              : `Tên & linh thú của bạn đã đổi thành ${pet.emoji} ${pet.title} (+${pet.cps} Xu/ngày).`
          }</div>
        </div>
      `;
      dom.hatchResultBox.classList.remove('hidden');

      // Always transform browser's identity (name + spirit beast) to the newly hatched pet!
      if (pet.rarity === 'epic' || pet.rarity === 'legendary') {
        save.equippedPetId = pet.id;
        if (root.CaroAudio) root.CaroAudio.playWin();
      } else {
        if (root.CaroAudio) root.CaroAudio.playChat();
      }
      if (socketRef && socketRef.connected) {
        socketRef.emit('rarePetHatched', {
          emoji: pet.emoji,
          name: pet.name,
          title: pet.title,
          rarity: pet.rarity,
        });
      }
    }

    persistSave();
    renderAll();
  }

  function adjustCoins(delta) {
    save.coins = Math.max(0, save.coins + delta);
    persistSave();
    renderAll();
  }

  function rewardGameWin(amount = 50) {
    adjustCoins(amount);
  }

  function penalizeGameLoss(amount = 50) {
    adjustCoins(-amount);
  }

  function init({ socket, showToast }) {
    socketRef = socket;
    toastFn = showToast || (() => {});
    loadSave();

    dom = {
      coinsEl: document.getElementById('eggCoins'),
      topbarCoinsEl: document.getElementById('topbarCoins'),
      cpsEl: document.getElementById('eggCps'),
      hatchedCountEl: document.getElementById('eggHatchedCount'),
      eggBtn: document.getElementById('btnTapEgg'),
      activeEggEmoji: document.getElementById('activeEggEmoji'),
      activeEggName: document.getElementById('activeEggName'),
      activeEggCost: document.getElementById('activeEggCost'),
      progressFill: document.getElementById('eggProgressFill'),
      progressText: document.getElementById('eggProgressText'),
      hatchResultBox: document.getElementById('hatchResultBox'),
      eggShop: document.getElementById('eggShopList'),
      tapLvText: document.getElementById('tapUpgradeInfo'),
      btnUpgradeTap: document.getElementById('btnUpgradeTap'),
      luckLvText: document.getElementById('luckUpgradeInfo'),
      btnUpgradeLuck: document.getElementById('btnUpgradeLuck'),
      petGrid: document.getElementById('petCollectionGrid'),
      collectionCountEl: document.getElementById('petCollectionCount'),
    };

    if (dom.eggBtn) {
      dom.eggBtn.addEventListener('click', handleEggTap);
    }
    if (dom.btnUpgradeTap) {
      dom.btnUpgradeTap.addEventListener('click', () => {
        const cost = getTapUpgradeCost();
        if (save.coins < cost) return;
        save.coins -= cost;
        save.tapLevel += 1;
        persistSave();
        renderAll();
      });
    }
    if (dom.btnUpgradeLuck) {
      dom.btnUpgradeLuck.addEventListener('click', () => {
        const cost = getLuckUpgradeCost();
        if (save.coins < cost) return;
        save.coins -= cost;
        save.luckLevel += 1;
        persistSave();
        renderAll();
      });
    }

    // Grant daily reward ONLY when a new calendar day starts (no continuous ticking)
    checkDailyReward();
    setInterval(checkDailyReward, 60000);

    // Sync equipped rare pet on socket connect
    if (socketRef) {
      socketRef.on('connect', () => {
        setTimeout(syncEquippedToServer, 300);
      });
      if (socketRef.connected) {
        setTimeout(syncEquippedToServer, 300);
      }
    }

    // Top-up / Buy Coins modal wiring
    const topupDialog = document.getElementById('topupDialog');
    const btnOpenTopup = document.getElementById('btnOpenTopup');
    const btnTopbarTopup = document.getElementById('btnTopbarTopup');
    const btnFooterDonate = document.getElementById('btnFooterDonate');
    const btnCloseTopup = document.getElementById('btnCloseTopup');
    const tabTopupCoins = document.getElementById('tabTopupCoins');
    const tabTopupDonate = document.getElementById('tabTopupDonate');
    const topupCoinsPane = document.getElementById('topupCoinsPane');
    const topupDonatePane = document.getElementById('topupDonatePane');
    const donateForm = document.getElementById('donateForm');
    const donateAmountInput = document.getElementById('donateAmountInput');
    const donateError = document.getElementById('donateError');
    const donateQrBox = document.getElementById('donateQrBox');
    const donateAmountLabel = document.getElementById('donateAmountLabel');
    const donateMemoText = document.getElementById('donateMemoText');
    const btnCopyDonateMemo = document.getElementById('btnCopyDonateMemo');
    const donateQrImg = document.getElementById('donateQrImg');
    const donateQrHint = document.getElementById('donateQrHint');
    const quickDonateRow = document.getElementById('quickDonateRow');
    const pkgBtns = Array.from(document.querySelectorAll('.topup-pkg'));

    function setTopupModalTab(tab) {
      const isCoins = tab === 'coins';
      if (tabTopupCoins) {
        tabTopupCoins.classList.toggle('active', isCoins);
        tabTopupCoins.setAttribute('aria-selected', String(isCoins));
      }
      if (tabTopupDonate) {
        tabTopupDonate.classList.toggle('active', !isCoins);
        tabTopupDonate.setAttribute('aria-selected', String(!isCoins));
      }
      if (topupCoinsPane) topupCoinsPane.classList.toggle('hidden', !isCoins);
      if (topupDonatePane) topupDonatePane.classList.toggle('hidden', isCoins);
    }

    function generateDonateQR(amountVal) {
      if (donateError) donateError.classList.add('hidden');
      const amt = Math.floor(Number(amountVal || 0));
      if (!Number.isFinite(amt) || amt < 2000 || amt > 50000000) {
        if (donateError) {
          donateError.textContent = 'Vui lòng nhập số tiền từ 2.000đ đến 50.000.000đ.';
          donateError.classList.remove('hidden');
        }
        return;
      }
      if (!socketRef || !socketRef.connected) {
        toastFn('Chưa kết nối được tới máy chủ.');
        return;
      }
      socketRef.emit('createDonateOrder', { amount: amt }, (res) => {
        if (!res || !res.ok) {
          if (donateError) {
            donateError.textContent = res?.error || 'Không tạo được mã QR.';
            donateError.classList.remove('hidden');
          }
          return;
        }
        if (donateQrBox) donateQrBox.classList.remove('hidden');
        if (donateAmountLabel) donateAmountLabel.textContent = `${res.amount.toLocaleString('vi-VN')}đ`;
        if (donateMemoText) donateMemoText.textContent = res.orderCode;
        if (res.configured && res.qrUrl && donateQrImg) {
          donateQrImg.src = res.qrUrl;
          donateQrImg.classList.remove('hidden');
          if (donateQrHint) {
            donateQrHint.textContent = `Ngân hàng ${res.bankId} · STK ${res.bankAccount}${res.bankAccountName ? ` · ${res.bankAccountName}` : ''} — Cảm ơn tấm lòng của bạn! 💖`;
          }
        } else {
          if (donateQrImg) donateQrImg.classList.add('hidden');
          if (donateQrHint) {
            donateQrHint.textContent = 'Admin chưa cấu hình tài khoản ngân hàng trên Render Environment.';
          }
        }
      });
    }

    if (tabTopupCoins) tabTopupCoins.addEventListener('click', () => setTopupModalTab('coins'));
    if (tabTopupDonate) tabTopupDonate.addEventListener('click', () => setTopupModalTab('donate'));
    if (btnFooterDonate) {
      btnFooterDonate.addEventListener('click', () => {
        setTopupModalTab('donate');
        if (topupDialog && typeof topupDialog.showModal === 'function') topupDialog.showModal();
      });
    }
    if (quickDonateRow) {
      quickDonateRow.addEventListener('click', (e) => {
        const chip = e.target.closest('.donate-chip');
        if (!chip) return;
        const amt = Number(chip.dataset.amount);
        if (donateAmountInput) donateAmountInput.value = String(amt);
        generateDonateQR(amt);
      });
    }
    if (donateForm) {
      donateForm.addEventListener('submit', (e) => {
        e.preventDefault();
        generateDonateQR(donateAmountInput?.value);
      });
    }
    if (btnCopyDonateMemo) {
      btnCopyDonateMemo.addEventListener('click', () => {
        if (!donateMemoText) return;
        navigator.clipboard.writeText(donateMemoText.textContent).then(() => {
          toastFn('Đã sao chép mã giao dịch ủng hộ!');
        });
      });
    }
    if (socketRef) {
      socketRef.on('donatePaid', ({ amount }) => {
        if (root.CaroAudio) root.CaroAudio.playWin();
        toastFn(`💖 Cảm ơn bạn đã ủng hộ ${Number(amount).toLocaleString('vi-VN')}đ cho CôngTúaOnline!`);
        if (topupDialog && topupDialog.open) topupDialog.close();
      });
    }
    const topupSummaryText = document.getElementById('topupSummaryText');
    const topupMemoText = document.getElementById('topupMemoText');
    const btnCopyMemo = document.getElementById('btnCopyMemo');
    const topupQrImg = document.getElementById('topupQrImg');
    const topupQrHint = document.getElementById('topupQrHint');
    const topupWaitingBar = document.getElementById('topupWaitingBar');
    const topupWaitingText = document.getElementById('topupWaitingText');
    const redeemForm = document.getElementById('redeemForm');
    const redeemCodeInput = document.getElementById('redeemCodeInput');
    const redeemFeedback = document.getElementById('redeemFeedback');

    let selectedPkg = { id: '10k', xu: 1000, price: '10.000đ' };
    let activeOrderCode = null;

    function requestDynamicOrder() {
      if (topupSummaryText) {
        topupSummaryText.textContent = `${selectedPkg.xu.toLocaleString('vi-VN')} Xu — ${selectedPkg.price}`;
      }
      if (!socketRef || !socketRef.connected) {
        if (topupMemoText) topupMemoText.textContent = 'Chưa kết nối server';
        return;
      }
      if (topupMemoText) topupMemoText.textContent = 'Đang tạo mã...';
      socketRef.emit('createTopupOrder', { pkgId: selectedPkg.id }, (res) => {
        if (!res || !res.ok) return;
        activeOrderCode = res.orderCode;
        if (topupMemoText) topupMemoText.textContent = res.orderCode;
        if (res.configured && res.qrUrl && topupQrImg) {
          topupQrImg.src = res.qrUrl;
          topupQrImg.classList.remove('hidden');
          if (topupWaitingBar) topupWaitingBar.classList.remove('hidden');
          if (topupWaitingText) {
            topupWaitingText.textContent = `Đang chờ xác nhận chuyển khoản mã ${res.orderCode} (3–10 giây sau khi chuyển)...`;
          }
          if (topupQrHint) {
            topupQrHint.textContent = `Ngân hàng ${res.bankId} · STK ${res.bankAccount}${res.bankAccountName ? ` · ${res.bankAccountName}` : ''}`;
          }
        } else {
          if (topupQrImg) topupQrImg.classList.add('hidden');
          if (topupWaitingBar) topupWaitingBar.classList.add('hidden');
          if (topupQrHint) {
            topupQrHint.textContent =
              'Admin chưa cấu hình BANK_ID & BANK_ACCOUNT trên Render Environment. Hãy cấu hình để hiện mã QR VietQR tự động.';
          }
        }
      });
    }

    function openTopup() {
      setTopupModalTab('coins');
      if (redeemFeedback) redeemFeedback.classList.add('hidden');
      if (topupDialog && typeof topupDialog.showModal === 'function') {
        topupDialog.showModal();
      }
      requestDynamicOrder();
    }

    if (socketRef) {
      socketRef.on('topupPaid', ({ orderCode, xu }) => {
        adjustCoins(xu);
        if (root.CaroAudio) root.CaroAudio.playWin();
        toastFn(`🎉 Thanh toán đơn ${orderCode} thành công! Đã cộng +${Number(xu).toLocaleString('vi-VN')} Xu!`);
        if (activeOrderCode === orderCode && topupDialog && topupDialog.open) {
          topupDialog.close();
        }
        activeOrderCode = null;
      });
    }

    if (btnOpenTopup) btnOpenTopup.addEventListener('click', openTopup);
    if (btnTopbarTopup) btnTopbarTopup.addEventListener('click', openTopup);
    if (btnCloseTopup) btnCloseTopup.addEventListener('click', () => topupDialog.close());
    if (topupDialog) {
      topupDialog.addEventListener('click', (e) => {
        if (e.target === topupDialog) topupDialog.close();
      });
    }

    pkgBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        pkgBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        selectedPkg = {
          id: btn.dataset.pkg,
          xu: Number(btn.dataset.xu),
          price: btn.dataset.price,
        };
        requestDynamicOrder();
      });
    });

    if (btnCopyMemo) {
      btnCopyMemo.addEventListener('click', () => {
        if (!topupMemoText) return;
        navigator.clipboard.writeText(topupMemoText.textContent).then(() => {
          toastFn('Đã sao chép nội dung chuyển khoản!');
        });
      });
    }

    const REDEEM_CODES = {
      CONGTUA10K: 1000,
      CONGTUA20K: 2500,
    };

    if (redeemForm) {
      redeemForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const code = (redeemCodeInput?.value || '').trim().toUpperCase();
        if (!code) return;
        const reward = REDEEM_CODES[code];
        if (!reward) {
          if (redeemFeedback) {
            redeemFeedback.textContent = 'Mã nạp Xu không hợp lệ. Vui lòng kiểm tra lại.';
            redeemFeedback.classList.remove('hidden');
          }
          return;
        }
        if (save.redeemedCodes.includes(code)) {
          if (redeemFeedback) {
            redeemFeedback.textContent = 'Bạn đã sử dụng mã này rồi.';
            redeemFeedback.classList.remove('hidden');
          }
          return;
        }
        save.redeemedCodes.push(code);
        adjustCoins(reward);
        if (redeemCodeInput) redeemCodeInput.value = '';
        if (redeemFeedback) redeemFeedback.classList.add('hidden');
        if (topupDialog) topupDialog.close();
        toastFn(`Nạp thành công +${reward.toLocaleString('vi-VN')} Xu!`);
      });
    }

    renderAll();
  }

  root.EggGame = {
    init,
    adjustCoins,
    rewardGameWin,
    penalizeGameLoss,
    getSaveData,
    loadFromAccount,
    renderAll,
  };
})(window);
