(function () {
  const el = document.getElementById('bgMascot');
  if (!el) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const img = el.querySelector('img');
  const SIZE_W = 84;
  const SIZE_H = 68;

  let x = Math.max(24, Math.random() * (window.innerWidth - SIZE_W - 48));
  let y = Math.max(72, Math.random() * (window.innerHeight - SIZE_H - 48));
  let angle = Math.random() * Math.PI * 2;
  let speed = 78; // px per second
  let targetAngle = angle;
  let nextTurnAt = performance.now() + 1800 + Math.random() * 2400;
  let lastTime = performance.now();

  function tick(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    // Periodically pick a new playful direction & slight speed variation
    if (now >= nextTurnAt) {
      targetAngle = angle + (Math.random() - 0.5) * 2.2;
      speed = 65 + Math.random() * 65;
      nextTurnAt = now + 1600 + Math.random() * 2600;
    }

    // Smoothly steer toward targetAngle
    let diff = targetAngle - angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    angle += diff * Math.min(1, dt * 2.5);

    let vx = Math.cos(angle) * speed;
    let vy = Math.sin(angle) * speed;

    x += vx * dt;
    y += vy * dt;

    const minX = 10;
    const minY = 66; // stay below topbar
    const maxX = Math.max(minX + 10, window.innerWidth - SIZE_W - 10);
    const maxY = Math.max(minY + 10, window.innerHeight - SIZE_H - 10);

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

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
})();
