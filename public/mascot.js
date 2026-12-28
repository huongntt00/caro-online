(function () {
  function startRoamer({ id, imgSelector, width, height, startXRatio, startYRatio, baseSpeed, speedVar, turnRate }) {
    const el = document.getElementById(id);
    if (!el) return null;
    const img = el.querySelector(imgSelector);

    let x = Math.min(Math.max(24, window.innerWidth * startXRatio), Math.max(24, window.innerWidth - width - 20));
    let y = Math.min(Math.max(76, window.innerHeight * startYRatio), Math.max(76, window.innerHeight - height - 20));
    let angle = Math.random() * Math.PI * 2;
    let targetAngle = angle;
    let speed = baseSpeed;
    let nextTurnAt = performance.now() + 1600 + Math.random() * 2200;

    return function step(now, dt) {
      if (now >= nextTurnAt) {
        targetAngle = angle + (Math.random() - 0.5) * 2.1;
        speed = baseSpeed + (Math.random() - 0.3) * speedVar;
        nextTurnAt = now + 1800 + Math.random() * 2600;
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
      if (img) {
        img.style.setProperty('--flip', String(flip));
      }
    };
  }

  const roamers = [
    startRoamer({
      id: 'bgMascot',
      imgSelector: '.bg-mascot-img',
      width: 84,
      height: 68,
      startXRatio: 0.08,
      startYRatio: 0.72,
      baseSpeed: 95,
      speedVar: 55,
      turnRate: 2.5,
    }),
    startRoamer({
      id: 'bgPrincess',
      imgSelector: '.bg-princess-img',
      width: 112,
      height: 126,
      startXRatio: 0.82,
      startYRatio: 0.22,
      baseSpeed: 76,
      speedVar: 38,
      turnRate: 1.8,
    }),
  ].filter(Boolean);

  if (roamers.length === 0) return;

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    for (let i = 0; i < roamers.length; i++) {
      roamers[i](now, dt);
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
