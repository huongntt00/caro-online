(function (root) {
  const layer = document.querySelector('.bg-mascot-layer');
  if (!layer) return;

  function createRoamerState(el, imgEl, width, height, startXRatio, startYRatio, baseSpeed, speedVar, turnRate) {
    let x = Math.min(Math.max(24, window.innerWidth * startXRatio), Math.max(24, window.innerWidth - width - 20));
    let y = Math.min(Math.max(76, window.innerHeight * startYRatio), Math.max(76, window.innerHeight - height - 20));
    let angle = Math.random() * Math.PI * 2;
    let targetAngle = angle;
    let speed = baseSpeed;
    let nextTurnAt = performance.now() + 1400 + Math.random() * 2200;

    return {
      el,
      step(now, dt) {
        if (now >= nextTurnAt) {
          targetAngle = angle + (Math.random() - 0.5) * 2.2;
          speed = baseSpeed + (Math.random() - 0.3) * speedVar;
          nextTurnAt = now + 1700 + Math.random() * 2600;
        }

        let diff = targetAngle - angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        angle += diff * Math.min(1, dt * turnRate);

        let vx = Math.cos(angle) * speed;
        let vy = Math.sin(angle) * speed;

        x += vx * dt;
        y += vy * dt;

        const minX = 10;
        const minY = 66;
        const maxX = Math.max(minX + 10, window.innerWidth - width - 10);
        const maxY = Math.max(minY + 10, window.innerHeight - height - 10);

        if (x <= minX) {
          x = minX;
          vx = Math.abs(vx);
          angle = Math.atan2(vy, vx);
          targetAngle = angle;
        } else if (x >= maxX) {
          x = maxX;
          vx = -Math.abs(vx);
          angle = Math.atan2(vy, vx);
          targetAngle = angle;
        }

        if (y <= minY) {
          y = minY;
          vy = Math.abs(vy);
          angle = Math.atan2(vy, vx);
          targetAngle = angle;
        } else if (y >= maxY) {
          y = maxY;
          vy = -Math.abs(vy);
          angle = Math.atan2(vy, vx);
          targetAngle = angle;
        }

        const flip = vx < 0 ? -1 : 1;
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        if (imgEl) {
          imgEl.style.setProperty('--flip', String(flip));
        }
      },
    };
  }

  const staticRoamers = [];
  const mascotEl = document.getElementById('bgMascot');
  if (mascotEl) {
    staticRoamers.push(
      createRoamerState(
        mascotEl,
        mascotEl.querySelector('.bg-mascot-img'),
        108,
        96,
        0.08,
        0.72,
        95,
        55,
        2.5
      )
    );
  }
  const princessEl = document.getElementById('bgPrincess');
  if (princessEl) {
    staticRoamers.push(
      createRoamerState(
        princessEl,
        princessEl.querySelector('.bg-princess-img'),
        112,
        126,
        0.82,
        0.22,
        76,
        38,
        1.8
      )
    );
  }

  // Dynamic online visitors roaming as cute animals
  const visitorMap = new Map();

  function syncVisitors(list, mySocketId) {
    if (!Array.isArray(list)) return;
    const activeIds = new Set();

    list.slice(0, 24).forEach((v) => {
      activeIds.add(v.id);
      const isMe = v.id === mySocketId;
      const existing = visitorMap.get(v.id);
      if (existing) {
        const tag = existing.el.querySelector('.visitor-tag');
        if (tag) {
          tag.textContent = v.name;
          tag.classList.toggle('is-me', isMe);
        }
        return;
      }

      const wrap = document.createElement('div');
      wrap.className = 'bg-visitor';
      const tag = document.createElement('span');
      tag.className = `visitor-tag${isMe ? ' is-me' : ''}`;
      tag.textContent = v.name;
      const animal = document.createElement('div');
      animal.className = 'visitor-animal';
      animal.textContent = v.animal || '🐶';

      wrap.appendChild(tag);
      wrap.appendChild(animal);
      layer.appendChild(wrap);

      const roamer = createRoamerState(
        wrap,
        animal,
        120,
        82,
        0.1 + Math.random() * 0.78,
        0.15 + Math.random() * 0.7,
        68 + Math.random() * 36,
        40,
        2.1
      );
      visitorMap.set(v.id, roamer);
    });

    for (const [id, roamer] of visitorMap.entries()) {
      if (!activeIds.has(id)) {
        roamer.el.remove();
        visitorMap.delete(id);
      }
    }
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    for (let i = 0; i < staticRoamers.length; i++) {
      staticRoamers[i].step(now, dt);
    }
    for (const roamer of visitorMap.values()) {
      roamer.step(now, dt);
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  root.BgRoamers = { syncVisitors };
})(window);
