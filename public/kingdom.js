(function () {
  const KD = window.KingdomData;
  if (!KD) return;

  let socketRef = null;
  let toastFn = () => {};
  let adjustCoinsFn = () => 0;
  let getCoinsFn = () => 0;
  let enterDuelFn = () => {};

  let kingdomData = null;
  let activeSubTab = 'royal'; // 'royal' | 'civil' | 'military' | 'family' | 'schemes'
  let timeOverride = 'auto'; // 'auto' | 'day' | 'night'
  let duelGameType = 'caro';
  let currentTriviaIdx = 0;
  let activeChallenge = null;
  let activeProposal = null;

  const $ = (id) => document.getElementById(id);

  function getVietnamHour() {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    const vn = new Date(utcMs + 7 * 3600000);
    return { hour: vn.getHours(), min: vn.getMinutes() };
  }

  function computeSkyMode() {
    if (timeOverride === 'day') return { mode: 'day', label: '☀️ Ban ngày (Xem trước)', timeText: '10:00 GMT+7' };
    if (timeOverride === 'night') return { mode: 'night', label: '🌙 Ban đêm (Xem trước)', timeText: '22:00 GMT+7' };
    const { hour, min } = getVietnamHour();
    const hh = String(hour).padStart(2, '0');
    const mm = String(min).padStart(2, '0');
    const timeText = `${hh}:${mm} GMT+7`;
    if (hour >= 5 && hour < 7) return { mode: 'dawn', label: '🌅 Bình Minh', timeText };
    if (hour >= 7 && hour < 17) return { mode: 'day', label: '☀️ Ban Ngày (Thiết Triều)', timeText };
    if (hour >= 17 && hour < 19) return { mode: 'sunset', label: '🌇 Hoàng Hôn', timeText };
    return { mode: 'night', label: '🌙 Ban Đêm (Mưu Kế Cung Đình)', timeText };
  }

  function applySkyTheme() {
    const view = $('kingdomView');
    if (!view) return;
    const sky = computeSkyMode();
    view.dataset.sky = sky.mode;
    const labelEl = $('kingdomSkyLabel');
    const timeEl = $('kingdomSkyTime');
    if (labelEl) labelEl.textContent = sky.label;
    if (timeEl) timeEl.textContent = sky.timeText;

    const btnAuto = $('btnSkyAuto');
    const btnDay = $('btnSkyDay');
    const btnNight = $('btnSkyNight');
    if (btnAuto) btnAuto.classList.toggle('active', timeOverride === 'auto');
    if (btnDay) btnDay.classList.toggle('active', timeOverride === 'day');
    if (btnNight) btnNight.classList.toggle('active', timeOverride === 'night');
    if (window.Kingdom3D) window.Kingdom3D.applySkyMode(sky.mode);
  }

  function fmtTime(ts) {
    const d = new Date(ts || Date.now());
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderProfile() {
    const me = kingdomData?.me;
    if (!me) return;

    const badgeEl = $('kdMyRankBadge');
    if (badgeEl) badgeEl.textContent = `${me.rankIcon} ${me.rankTitle}`;

    const nameEl = $('kdMyName');
    if (nameEl) nameEl.textContent = `${me.animal} ${me.name}`;

    const meritEl = $('kdMyMerit');
    const prestigeEl = $('kdMyPrestige');
    const salaryEl = $('kdMySalary');
    if (meritEl) meritEl.textContent = me.merit.toLocaleString('vi-VN');
    if (prestigeEl) prestigeEl.textContent = me.prestige.toLocaleString('vi-VN');
    if (salaryEl) salaryEl.textContent = `+${me.dailyXu} Xu/ngày`;

    const famEl = $('kdMyFamilySummary');
    if (famEl) {
      const parts = [];
      if (me.spouseName) parts.push(`💍 Phu thê: <strong>${escapeHtml(me.spouseName)}</strong>`);
      if (me.parentName) parts.push(`🏮 Nghĩa phụ/mẫu: <strong>${escapeHtml(me.parentName)}</strong>`);
      if (me.childrenNames?.length) parts.push(`👶 Con nuôi: <strong>${escapeHtml(me.childrenNames.join(', '))}</strong>`);
      famEl.innerHTML = parts.length
        ? parts.join(' &nbsp;•&nbsp; ')
        : 'Chưa kết hôn hay nhận con nuôi — vào mục <strong>Gia Tộc</strong> để lập phủ đệ!';
    }

    const btnSoldier = $('btnKdPromoteSoldier');
    if (btnSoldier) {
      btnSoldier.classList.toggle('hidden', me.role !== 'commoner');
      btnSoldier.disabled = me.merit < 30 || me.prestige < 10;
    }

    const btnSalary = $('btnKdClaimSalary');
    if (btnSalary) {
      btnSalary.disabled = Boolean(me.claimedSalaryToday);
      btnSalary.textContent = me.claimedSalaryToday
        ? '✅ Đã lĩnh Bổng Lộc hôm nay'
        : `💰 Lĩnh Bổng Lộc (+${me.dailyXu} Xu)`;
    }

    const popEl = $('kdPopulationStat');
    if (popEl) {
      const occupied = Object.keys(kingdomData.seats || {}).length;
      popEl.textContent = `${occupied}/30 ghế đã có chủ • ${kingdomData.onlineCitizens?.length || 1} thần dân online`;
    }

    const decreeBar = $('kdDecreeBanner');
    const decreeText = $('kdDecreeText');
    if (decreeBar && decreeText) {
      if (kingdomData.decree?.text) {
        decreeBar.classList.remove('hidden');
        decreeText.textContent = `📜 THÁNH CHỈ (${kingdomData.decree.by}): "${kingdomData.decree.text}"`;
      } else {
        decreeBar.classList.add('hidden');
      }
    }
  }

  function renderSeatsGroup(group) {
    const grid = $('kdSeatsGrid');
    if (!grid || !kingdomData) return;
    const seats = KD.SEATS.filter((s) => s.group === group);
    const me = kingdomData.me;

    grid.innerHTML = seats
      .map((seat) => {
        const holder = kingdomData.seats?.[seat.id] || null;
        const isMe = holder && me && holder.clientId === me.clientId;
        const shielded = holder && holder.shieldedUntil && holder.shieldedUntil > Date.now();
        const meetsReq = me && me.merit >= seat.reqMerit && me.prestige >= seat.reqPrestige;

        let statusHtml = '<span class="kd-seat-vacant">Ghế đang trống — Chờ anh hùng!</span>';
        if (holder) {
          statusHtml = `
            <div class="kd-seat-holder">
              <span class="kd-holder-name">${escapeHtml(holder.animal)} ${escapeHtml(holder.name)}</span>
              <span class="kd-online-dot ${holder.online ? 'on' : 'off'}">${holder.online ? 'Online' : 'Vắng mặt'}</span>
            </div>
            ${holder.spouseName ? `<div class="kd-holder-sub">💍 Phu thê: ${escapeHtml(holder.spouseName)}</div>` : ''}
            ${shielded ? `<div class="kd-shield-tag">🛡️ Kim Bài Miễn Chiến</div>` : ''}
          `;
        }

        let actionHtml = '';
        if (isMe) {
          actionHtml = `<button type="button" class="btn btn-secondary btn-sm" disabled>✨ Chức vị của bạn</button>`;
        } else if (!holder) {
          actionHtml = `<button type="button" class="btn btn-primary btn-sm kd-seat-action" data-seat="${seat.id}" ${meetsReq ? '' : 'disabled'}>
            ${meetsReq ? '👑 Nhậm chức ngay' : `Cần ${seat.reqMerit} CT / ${seat.reqPrestige} UD`}
          </button>`;
        } else {
          const label = holder.online ? '⚔️ Khiêu chiến Lôi Đài' : '⚔️ Soán ngôi (Vắng mặt)';
          actionHtml = `<button type="button" class="btn btn-danger-outline btn-sm kd-seat-action" data-seat="${seat.id}" ${meetsReq && !shielded ? '' : 'disabled'}>
            ${shielded ? '🛡️ Đang miễn chiến' : meetsReq ? label : `Cần ${seat.reqMerit} CT / ${seat.reqPrestige} UD`}
          </button>`;
        }

        return `
          <article class="kd-seat-card tier-${seat.tier} ${isMe ? 'is-me' : ''} ${holder ? 'occupied' : 'vacant'}">
            <div class="kd-seat-top">
              <span class="kd-seat-icon">${seat.icon}</span>
              <div class="kd-seat-title-wrap">
                <h4 class="kd-seat-name">${escapeHtml(seat.name)}</h4>
                <span class="kd-seat-salary">Bổng lộc: +${seat.dailyXu} Xu/ngày</span>
              </div>
            </div>
            <p class="kd-seat-skill">${escapeHtml(seat.skill)}</p>
            <div class="kd-seat-req">Điều kiện: <strong>${seat.reqMerit}</strong> Công Trạng • <strong>${seat.reqPrestige}</strong> Uy Danh</div>
            <div class="kd-seat-holder-box">${statusHtml}</div>
            <div class="kd-seat-foot">${actionHtml}</div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('.kd-seat-action').forEach((btn) => {
      btn.addEventListener('click', () => {
        const seatId = btn.dataset.seat;
        if (!seatId || !socketRef) return;
        socketRef.emit('kingdomClaimOrChallenge', { seatId, gameType: duelGameType }, (res) => {
          if (!res || !res.ok) {
            toastFn(res?.error || 'Không thể thực hiện.');
            return;
          }
          toastFn(res.message);
        });
      });
    });
  }

  function renderFamilyPane() {
    const listEl = $('kdOnlineCitizensList');
    if (!listEl || !kingdomData) return;
    const me = kingdomData.me;
    const others = (kingdomData.onlineCitizens || []).filter((c) => !me || c.clientId !== me.clientId);

    if (!others.length) {
      listEl.innerHTML = '<div class="empty-state">Hiện chỉ có một mình bạn đang dạo chơi trong Vương Quốc. Hãy rủ thêm bạn bè cùng vào để Cầu Hôn & Nhận Con Nuôi nhé!</div>';
      return;
    }

    listEl.innerHTML = others
      .map(
        (c) => `
        <div class="kd-citizen-row">
          <div class="kd-citizen-info">
            <span class="kd-citizen-name">${escapeHtml(c.animal)} ${escapeHtml(c.name)}</span>
            <span class="kd-citizen-rank">${escapeHtml(c.rankIcon)} ${escapeHtml(c.rankTitle)}</span>
          </div>
          <div class="kd-citizen-actions">
            <button type="button" class="btn btn-outline btn-sm kd-btn-marry" data-id="${escapeHtml(c.clientId)}">💍 Cầu hôn</button>
            ${
              me && me.tier >= 3
                ? `<button type="button" class="btn btn-secondary btn-sm kd-btn-adopt" data-id="${escapeHtml(c.clientId)}">🏮 Nhận con nuôi</button>`
                : ''
            }
          </div>
        </div>
      `
      )
      .join('');

    listEl.querySelectorAll('.kd-btn-marry').forEach((btn) => {
      btn.addEventListener('click', () => {
        socketRef?.emit('kingdomProposeMarriage', { targetClientId: btn.dataset.id }, (res) => {
          toastFn(res?.ok ? res.message : res?.error || 'Không thể cầu hôn.');
        });
      });
    });

    listEl.querySelectorAll('.kd-btn-adopt').forEach((btn) => {
      btn.addEventListener('click', () => {
        socketRef?.emit('kingdomAdoptChild', { targetClientId: btn.dataset.id }, (res) => {
          toastFn(res?.ok ? res.message : res?.error || 'Không thể nhận con nuôi.');
        });
      });
    });
  }

  function renderSchemesPane() {
    const select = $('kdSchemeTarget');
    if (!select || !kingdomData) return;
    const me = kingdomData.me;
    const occupiedSeats = KD.SEATS.filter((s) => {
      const h = kingdomData.seats?.[s.id];
      return h && (!me || h.clientId !== me.clientId);
    });

    if (!occupiedSeats.length) {
      select.innerHTML = '<option value="">Chưa có quan nào khác để tung mưu kế</option>';
    } else {
      select.innerHTML = occupiedSeats
        .map((s) => {
          const h = kingdomData.seats[s.id];
          return `<option value="${s.id}">${s.icon} ${escapeHtml(s.name)} — ${escapeHtml(h.name)}</option>`;
        })
        .join('');
    }

    const decreeBox = $('kdKingDecreeBox');
    if (decreeBox) {
      const isKing = me && kingdomData.seats?.king?.clientId === me.clientId;
      decreeBox.classList.toggle('hidden', !isKing);
    }
  }

  function renderChronicle() {
    const el = $('kdChronicleList');
    if (!el || !kingdomData) return;
    const items = kingdomData.chronicle || [];
    if (!items.length) {
      el.innerHTML = '<div class="empty-state">Chưa có biến cố nào trong triều đình.</div>';
      return;
    }
    el.innerHTML = items
      .map(
        (item) => `
        <div class="kd-chronicle-item type-${escapeHtml(item.type || 'normal')}">
          <span class="kd-chronicle-time mono">${fmtTime(item.ts)}</span>
          <span class="kd-chronicle-text">${escapeHtml(item.text)}</span>
        </div>
      `
      )
      .join('');
  }

  function renderChat() {
    const el = $('kdChatMessages');
    if (!el || !kingdomData) return;
    const list = kingdomData.chat || [];
    if (!list.length) {
      el.innerHTML = '<div class="empty-state">Sảnh Triều Đình đang tĩnh lặng. Hãy lên tiếng chiêu mộ đồng minh!</div>';
      return;
    }
    el.innerHTML = list
      .map(
        (m) => `
        <div class="kd-chat-msg tier-${m.tier || 0}">
          <span class="kd-chat-rank">[${escapeHtml(m.rankIcon)} ${escapeHtml(m.rankTitle)}]</span>
          <strong class="kd-chat-sender">${escapeHtml(m.animal)} ${escapeHtml(m.sender)}:</strong>
          <span class="kd-chat-text">${escapeHtml(m.text)}</span>
        </div>
      `
      )
      .join('');
    el.scrollTop = el.scrollHeight;
  }

  const LOC_TITLES = {
    royal: '👑 Thái Hòa Điện — Hoàng Tộc (10 ghế)',
    civil: '📜 Văn Hoa Điện — 10 Quan Văn',
    military: '⚔️ Võ Anh Điện — 10 Quan Võ & Lôi Đài',
    family: '💍 Hoa Viên Phủ Đệ — Gia Tộc & Cầu Hôn',
    schemes: '🌙 Tháp Mật Thất — Mưu Kế & Thánh Chỉ',
    square: '🏛️ Quảng Trường Kinh Thành — Nhiệm Vụ & Bổng Lộc',
  };

  function openLocation(loc) {
    activeSubTab = LOC_TITLES[loc] ? loc : 'royal';
    const titleEl = $('kdLocModalTitle');
    if (titleEl) titleEl.textContent = LOC_TITLES[activeSubTab];
    renderActiveTab();
    const dlg = $('kdLocationDialog');
    if (dlg && !dlg.open) dlg.showModal();
  }

  function renderWorldMapOverlays() {
    if (!kingdomData) return;
    const seats = kingdomData.seats || {};
    const royalCount = KD.SEATS.filter((s) => s.group === 'royal' && seats[s.id]).length;
    const civilCount = KD.SEATS.filter((s) => s.group === 'civil' && seats[s.id]).length;
    const milCount = KD.SEATS.filter((s) => s.group === 'military' && seats[s.id]).length;

    const hsRoyal = $('hsRoyalSub');
    if (hsRoyal) {
      hsRoyal.textContent = seats.king
        ? `Vua: ${seats.king.name} (${royalCount}/10)`
        : `Ngai Vàng trống • ${royalCount}/10`;
    }
    const hsCivil = $('hsCivilSub');
    if (hsCivil) hsCivil.textContent = `10 Quan Văn • ${civilCount}/10`;
    const hsMil = $('hsMilitarySub');
    if (hsMil) hsMil.textContent = `10 Quan Võ • ${milCount}/10`;

    // Sync 3D citizens strolling in the Three.js Kingdom World
    if (window.Kingdom3D) {
      window.Kingdom3D.syncCitizens(kingdomData.onlineCitizens || []);
    }
  }

  function renderActiveTab() {
    document.querySelectorAll('.kd-subtab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.kdtab === activeSubTab);
    });
    const titleEl = $('kdLocModalTitle');
    if (titleEl && LOC_TITLES[activeSubTab]) titleEl.textContent = LOC_TITLES[activeSubTab];

    const seatsWrap = $('kdSeatsWrap');
    const familyPane = $('kdFamilyPane');
    const schemesPane = $('kdSchemesPane');
    const squarePane = $('kdSquarePane');

    seatsWrap?.classList.add('hidden');
    familyPane?.classList.add('hidden');
    schemesPane?.classList.add('hidden');
    squarePane?.classList.add('hidden');

    if (activeSubTab === 'royal' || activeSubTab === 'civil' || activeSubTab === 'military') {
      seatsWrap?.classList.remove('hidden');
      renderSeatsGroup(activeSubTab);
    } else if (activeSubTab === 'family') {
      familyPane?.classList.remove('hidden');
      renderFamilyPane();
    } else if (activeSubTab === 'schemes') {
      schemesPane?.classList.remove('hidden');
      renderSchemesPane();
    } else if (activeSubTab === 'square') {
      squarePane?.classList.remove('hidden');
    }
  }

  function renderAll() {
    applySkyTheme();
    if (!kingdomData) return;
    renderProfile();
    renderWorldMapOverlays();
    renderActiveTab();
    renderChronicle();
    renderChat();
  }

  function openTriviaModal() {
    const dlg = $('kdTriviaDialog');
    if (!dlg) return;
    currentTriviaIdx = Math.floor(Math.random() * KD.TRIVIA_BANK.length);
    const q = KD.TRIVIA_BANK[currentTriviaIdx];
    $('kdTriviaQuestion').textContent = q.q;
    const optsEl = $('kdTriviaOptions');
    optsEl.innerHTML = q.opts
      .map(
        (opt, i) =>
          `<button type="button" class="btn btn-outline kd-trivia-opt" data-idx="${i}">${String.fromCharCode(65 + i)}. ${escapeHtml(opt)}</button>`
      )
      .join('');

    optsEl.querySelectorAll('.kd-trivia-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        const answerIdx = Number(btn.dataset.idx);
        socketRef?.emit('kingdomDoQuest', { type: 'trivia', questionIdx: currentTriviaIdx, answerIdx }, (res) => {
          dlg.close();
          toastFn(res?.ok ? res.message : res?.error || 'Không thể nộp bài Khoa Cử.');
        });
      });
    });
    dlg.showModal();
  }

  function bindEvents() {
    // Day/Night switcher
    $('btnSkyAuto')?.addEventListener('click', () => {
      timeOverride = 'auto';
      applySkyTheme();
    });
    $('btnSkyDay')?.addEventListener('click', () => {
      timeOverride = 'day';
      applySkyTheme();
    });
    $('btnSkyNight')?.addEventListener('click', () => {
      timeOverride = 'night';
      applySkyTheme();
    });

    // Palace Building Hotspots on the 3D World
    document.querySelectorAll('.kd-hotspot').forEach((btn) => {
      btn.addEventListener('click', () => {
        const loc = btn.dataset.loc || 'royal';
        if (window.Kingdom3D) window.Kingdom3D.focusLocation(loc);
        openLocation(loc);
      });
    });

    $('btnKdResetCam')?.addEventListener('click', () => {
      if (window.Kingdom3D) window.Kingdom3D.resetCamera();
    });

    // Right rail Chat / Chronicle tabs
    $('btnKdTabChat')?.addEventListener('click', () => {
      $('btnKdTabChat')?.classList.add('active');
      $('btnKdTabChronicle')?.classList.remove('active');
      $('kdRailChatPane')?.classList.remove('hidden');
      $('kdRailChroniclePane')?.classList.add('hidden');
    });
    $('btnKdTabChronicle')?.addEventListener('click', () => {
      $('btnKdTabChronicle')?.classList.add('active');
      $('btnKdTabChat')?.classList.remove('active');
      $('kdRailChroniclePane')?.classList.remove('hidden');
      $('kdRailChatPane')?.classList.add('hidden');
    });

    // 3D Character Reference Viewer Modal + 360° Turntable
    const CHAR_DESCS = {
      king: '<strong>Hoàng Đế:</strong> Long bào hoàng kim thêu rồng, Mũ Bình Thiên đính ngọc rủ, vòng hào quang đế vương.',
      queen: '<strong>Hoàng Hậu:</strong> Phượng bào đỏ thẫm viền vàng, Phượng Quan đính hồng ngọc, uy nghi mẫu nghi thiên hạ.',
      prince: '<strong>Hoàng Tử:</strong> Trường bào lam ngọc bạch kim, trâm cài vàng, phong thái trữ quân.',
      princess: '<strong>Công Chúa:</strong> Hán phục hoa sen hồng phấn viền vàng, búi tóc hoa ngọc thanh tú.',
      civil: '<strong>Quan Văn:</strong> Quan phục xanh chàm thêu vân mây, Mũ Cánh Chuồn đen, tay cầm Hốt Ngọc.',
      military: '<strong>Quan Võ:</strong> Chiến giáp vảy vàng-đỏ, áo choàng đỏ bay phấp phới, mũ trụ lông đỏ & trường kích.',
      soldier: '<strong>Quân Lính:</strong> Giáp da đồng tuần tra, mũ sắt chóp nhọn, giáo dài bảo vệ kinh thành.',
      commoner: '<strong>Thường Dân:</strong> Áo vải thô mộc mạc, nón lá tre truyền thống — khởi đầu hành trình leo đỉnh quyền lực!',
    };
    $('btnOpenCharRef')?.addEventListener('click', () => {
      const dlg = $('kdCharRefDialog');
      if (dlg) {
        dlg.showModal();
        if (window.Kingdom3D) window.Kingdom3D.showCharacterTurntable('kdTurntableMount', 'king');
      }
    });
    $('btnCloseCharRef')?.addEventListener('click', () => $('kdCharRefDialog')?.close());
    $('kdCharRefDialog')?.addEventListener('click', (e) => {
      if (e.target === $('kdCharRefDialog')) $('kdCharRefDialog').close();
    });
    document.querySelectorAll('.kd-class-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset.cat || 'king';
        document.querySelectorAll('.kd-class-btn').forEach((b) => b.classList.toggle('active', b === btn));
        const desc = $('kdCharClassDesc');
        if (desc && CHAR_DESCS[cat]) desc.innerHTML = CHAR_DESCS[cat];
        if (window.Kingdom3D) window.Kingdom3D.showCharacterTurntable('kdTurntableMount', cat);
      });
    });

    $('btnCloseKdLoc')?.addEventListener('click', () => $('kdLocationDialog')?.close());
    $('kdLocationDialog')?.addEventListener('click', (e) => {
      if (e.target === $('kdLocationDialog')) $('kdLocationDialog').close();
    });

    // Town Square modal quick buttons delegate to main quest actions
    document.querySelector('.kd-sq-patrol')?.addEventListener('click', () => $('btnKdQuestPatrol')?.click());
    document.querySelector('.kd-sq-trivia')?.addEventListener('click', () => {
      $('kdLocationDialog')?.close();
      openTriviaModal();
    });
    document.querySelector('.kd-sq-tribute')?.addEventListener('click', () => $('btnKdQuestTribute')?.click());
    document.querySelector('.kd-sq-salary')?.addEventListener('click', () => $('btnKdClaimSalary')?.click());
    document.querySelector('.kd-sq-soldier')?.addEventListener('click', () => $('btnKdPromoteSoldier')?.click());

    // Subtabs
    document.querySelectorAll('.kd-subtab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSubTab = btn.dataset.kdtab;
        renderActiveTab();
      });
    });

    // Duel game selector
    $('kdDuelGameSelect')?.addEventListener('change', (e) => {
      duelGameType = e.target.value || 'caro';
    });

    // Quests & Progression
    $('btnKdQuestPatrol')?.addEventListener('click', () => {
      socketRef?.emit('kingdomDoQuest', { type: 'patrol' }, (res) => {
        toastFn(res?.ok ? res.message : res?.error || 'Không thể tuần tra.');
      });
    });

    $('btnKdQuestTrivia')?.addEventListener('click', openTriviaModal);
    $('btnCloseKdTrivia')?.addEventListener('click', () => $('kdTriviaDialog')?.close());

    $('btnKdQuestTribute')?.addEventListener('click', () => {
      if (getCoinsFn() < 50) {
        toastFn('Cần ít nhất 50 Xu để dâng lễ Cống Nạp Ngân Khố!');
        return;
      }
      socketRef?.emit('kingdomDoQuest', { type: 'tribute' }, (res) => {
        if (!res || !res.ok) {
          toastFn(res?.error || 'Không thể cống nạp.');
          return;
        }
        adjustCoinsFn(-50);
        toastFn(res.message);
      });
    });

    $('btnKdClaimSalary')?.addEventListener('click', () => {
      socketRef?.emit('kingdomClaimSalary', (res) => {
        if (!res || !res.ok) {
          toastFn(res?.error || 'Không thể lĩnh bổng lộc.');
          return;
        }
        adjustCoinsFn(res.xu);
        toastFn(res.message);
      });
    });

    $('btnKdPromoteSoldier')?.addEventListener('click', () => {
      socketRef?.emit('kingdomPromoteSoldier', (res) => {
        toastFn(res?.ok ? res.message : res?.error || 'Chưa đủ điều kiện nhập ngũ.');
      });
    });

    // Schemes
    $('btnKdSchemeRumor')?.addEventListener('click', () => {
      const targetSeatId = $('kdSchemeTarget')?.value;
      if (!targetSeatId) return toastFn('Chưa chọn mục tiêu.');
      if (getCoinsFn() < 60) return toastFn('Cần 60 Xu để Tung Tin Đồn!');
      socketRef?.emit('kingdomScheme', { type: 'rumor', targetSeatId }, (res) => {
        if (!res?.ok) return toastFn(res?.error || 'Thất bại.');
        adjustCoinsFn(-60);
        toastFn(res.message);
      });
    });

    $('btnKdSchemeImpeach')?.addEventListener('click', () => {
      const targetSeatId = $('kdSchemeTarget')?.value;
      if (!targetSeatId) return toastFn('Chưa chọn mục tiêu.');
      if (getCoinsFn() < 100) return toastFn('Cần 100 Xu để dâng Tấu Sớ Luận Tội!');
      socketRef?.emit('kingdomScheme', { type: 'impeach', targetSeatId }, (res) => {
        if (!res?.ok) return toastFn(res?.error || 'Thất bại.');
        adjustCoinsFn(-100);
        toastFn(res.message);
      });
    });

    $('btnKdSchemeShield')?.addEventListener('click', () => {
      if (getCoinsFn() < 150) return toastFn('Cần 150 Xu để kích hoạt Kim Bài Miễn Chiến!');
      socketRef?.emit('kingdomScheme', { type: 'shield' }, (res) => {
        if (!res?.ok) return toastFn(res?.error || 'Thất bại.');
        adjustCoinsFn(-150);
        toastFn(res.message);
      });
    });

    // King Decree
    $('kdDecreeForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('kdDecreeInput');
      const text = input?.value.trim();
      if (!text) return;
      socketRef?.emit('kingdomDecree', { text }, (res) => {
        if (res?.ok && input) input.value = '';
        toastFn(res?.ok ? res.message : res?.error || 'Không thể ban Thánh Chỉ.');
      });
    });

    // Court Chat
    $('kdChatForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('kdChatInput');
      const text = input?.value.trim();
      if (!text) return;
      socketRef?.emit('kingdomChat', { text }, (res) => {
        if (res?.ok && input) input.value = '';
      });
    });

    // Incoming Challenge modal
    $('btnKdAcceptChallenge')?.addEventListener('click', () => {
      if (!activeChallenge) return;
      const ch = activeChallenge;
      activeChallenge = null;
      $('kdChallengeDialog')?.close();
      socketRef?.emit('kingdomRespondChallenge', { challengeId: ch.challengeId, accept: true }, (res) => {
        if (!res?.ok) toastFn(res?.error || 'Không thể nhận chiến thư.');
      });
    });
    $('btnKdDeclineChallenge')?.addEventListener('click', () => {
      if (!activeChallenge) return;
      const ch = activeChallenge;
      activeChallenge = null;
      $('kdChallengeDialog')?.close();
      socketRef?.emit('kingdomRespondChallenge', { challengeId: ch.challengeId, accept: false }, (res) => {
        toastFn(res?.ok ? res.message : res?.error || 'Đã từ chối.');
      });
    });

    // Incoming Marriage modal
    $('btnKdAcceptMarriage')?.addEventListener('click', () => {
      if (!activeProposal) return;
      const p = activeProposal;
      activeProposal = null;
      $('kdMarriageDialog')?.close();
      socketRef?.emit('kingdomRespondMarriage', { proposalId: p.proposalId, accept: true }, (res) => {
        toastFn(res?.ok ? res.message : res?.error || 'Không thể kết hôn.');
      });
    });
    $('btnKdDeclineMarriage')?.addEventListener('click', () => {
      if (!activeProposal) return;
      const p = activeProposal;
      activeProposal = null;
      $('kdMarriageDialog')?.close();
      socketRef?.emit('kingdomRespondMarriage', { proposalId: p.proposalId, accept: false }, (res) => {
        toastFn(res?.ok ? res.message : 'Đã từ chối.');
      });
    });
  }

  function init({ socket, showToast, adjustCoins, getCoins, onDuelStart } = {}) {
    socketRef = socket || null;
    if (typeof showToast === 'function') toastFn = showToast;
    if (typeof adjustCoins === 'function') adjustCoinsFn = adjustCoins;
    if (typeof getCoins === 'function') getCoinsFn = getCoins;
    if (typeof onDuelStart === 'function') enterDuelFn = onDuelStart;

    bindEvents();
    applySkyTheme();
    setInterval(applySkyTheme, 30000);

    if (socketRef) {
      socketRef.on('kingdomState', (st) => {
        kingdomData = st;
        renderAll();
      });

      socketRef.on('kingdomChatMessage', (msg) => {
        if (!kingdomData) return;
        kingdomData.chat = [...(kingdomData.chat || []), msg].slice(-40);
        renderChat();
      });

      socketRef.on('kingdomNotice', ({ text } = {}) => {
        if (text) toastFn(text);
      });

      socketRef.on('kingdomChallengeIncoming', (ch) => {
        activeChallenge = ch;
        const gameNames = { caro: 'Cờ Caro', xiangqi: 'Cờ Tướng', chess: 'Cờ Vua', go: 'Cờ Vây' };
        const body = $('kdChallengeBody');
        if (body) {
          body.innerHTML = `
            <strong>${escapeHtml(ch.challengerAnimal)} ${escapeHtml(ch.challengerName)}</strong> gửi Chiến Thư thách đấu Lôi Đài môn <strong>${gameNames[ch.gameType] || 'Cờ Caro'}</strong> để tranh đoạt chức <strong>${escapeHtml(ch.seatIcon)} ${escapeHtml(ch.seatName)}</strong> của bạn!<br/><br/>
            Nếu từ chối hoặc không ứng chiến trong 25 giây, bạn sẽ tự động mất chức vị này.
          `;
        }
        $('kdChallengeDialog')?.showModal();
      });

      socketRef.on('kingdomMarriageIncoming', (prop) => {
        activeProposal = prop;
        const body = $('kdMarriageBody');
        if (body) {
          body.innerHTML = `
            <strong>${escapeHtml(prop.fromAnimal)} ${escapeHtml(prop.fromName)}</strong> (${escapeHtml(prop.fromRank)}) mang sính lễ tới cầu hôn bạn! Bạn có đồng ý kết duyên phu thê và cùng hưởng bổng lộc phủ đệ không?
          `;
        }
        $('kdMarriageDialog')?.showModal();
      });

      socketRef.on('kingdomDuelStart', (payload) => {
        enterDuelFn(payload);
      });

      refresh();
    }
  }

  function refresh() {
    applySkyTheme();
    if (window.Kingdom3D) {
      window.Kingdom3D.mount('kdWorldStage', {
        onSelectLocation: (loc) => openLocation(loc),
      });
      setTimeout(() => window.Kingdom3D.handleResize(), 60);
    }
    if (socketRef) {
      socketRef.emit('kingdomGetState', (res) => {
        if (res?.ok && res.state) {
          kingdomData = res.state;
          renderAll();
        }
      });
    }
  }

  function awardBoardWin() {
    if (socketRef) {
      socketRef.emit('kingdomAwardMatchMerit', { won: true });
    }
  }

  window.KingdomGame = {
    init,
    refresh,
    awardBoardWin,
  };
})();
