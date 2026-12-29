(function () {
  // Full-screen Three.js 3D Engine for Vương Quốc Vô Tri
  let scene, camera, renderer;
  let containerEl = null;
  let animationId = null;
  let raycaster, pointer;
  let isMounted = false;
  let clock = null;

  // Lighting & Atmosphere
  let hemiLight, dirLight, sunMesh, moonMesh, starField, petalGroup, nightLightsGroup;
  let currentSky = 'day';

  // Camera orbit state
  const camTarget = { x: 0, y: 1.5, z: 0 };
  const desiredTarget = { x: 0, y: 1.5, z: 0 };
  let camTheta = 0.08;
  let camPhi = 0.62; // elevation angle
  let camRadius = 48;
  let desiredRadius = 48;
  let isDragging = false;
  let dragMoved = false;
  let prevMouse = { x: 0, y: 0 };

  // Interactive landmarks & 3D citizens
  const landmarkMeshes = []; // { loc, group, worldPos, labelEl }
  const citizenActors = new Map(); // clientId -> { group, legs, basePos, angle, speed, labelEl, roleKey }
  const animatedBanners = [];
  let waterMesh = null;
  let onSelectLocationCb = () => {};

  // Preview turntable scene (for 3D Character Reference Viewer)
  let previewRenderer = null;
  let previewScene = null;
  let previewCamera = null;
  let previewCharGroup = null;
  let previewAnimId = null;

  function getRoleCategory(role, tier) {
    if (role === 'king') return 'king';
    if (role === 'queen') return 'queen';
    if (String(role || '').startsWith('prince_')) return 'prince';
    if (String(role || '').startsWith('princess_')) return 'princess';
    if (role === 'soldier') return 'soldier';
    if (window.KingdomData) {
      const seat = window.KingdomData.getSeatById(role);
      if (seat?.group === 'civil') return 'civil';
      if (seat?.group === 'military') return 'military';
    }
    if (tier >= 3) return 'civil';
    return 'commoner';
  }

  // ===== 3D "VÔ TRI" GOOFY MINIMALIST BEAN CHARACTER BUILDER (8 DISTINCT CLASSES) =====
  function build3DCharacter(category) {
    const T = window.THREE;
    const g = new T.Group();

    const palettes = {
      king: { robe: 0xfacc15, trim: 0xdc2626, sash: 0xef4444, skin: 0xffe4c4, hair: 0x1c1917 },
      queen: { robe: 0xef4444, trim: 0xfacc15, sash: 0xf59e0b, skin: 0xffe8d6, hair: 0x1c1917 },
      prince: { robe: 0x38bdf8, trim: 0xffffff, sash: 0x1d4ed8, skin: 0xffe4c4, hair: 0x1c1917 },
      princess: { robe: 0xf9a8d4, trim: 0xfef08a, sash: 0xf472b6, skin: 0xffe8e0, hair: 0x1c1917 },
      civil: { robe: 0x1e3a8a, trim: 0x93c5fd, sash: 0xfbbf24, skin: 0xffdfc4, hair: 0x1c1917 },
      military: { robe: 0xb91c1c, trim: 0xf59e0b, sash: 0xfacc15, skin: 0xf5cba7, hair: 0x1c1917 },
      soldier: { robe: 0x78716c, trim: 0xb45309, sash: 0xdc2626, skin: 0xf5cba7, hair: 0x1c1917 },
      commoner: { robe: 0xd6b88d, trim: 0x78350f, sash: 0x92400e, skin: 0xffdfc4, hair: 0x292524 },
    };
    const p = palettes[category] || palettes.commoner;

    const robeMat = new T.MeshStandardMaterial({ color: p.robe, roughness: 0.45, metalness: 0.08 });
    const trimMat = new T.MeshStandardMaterial({ color: p.trim, roughness: 0.35, metalness: 0.25 });
    const sashMat = new T.MeshStandardMaterial({ color: p.sash, roughness: 0.45 });
    const skinMat = new T.MeshStandardMaterial({ color: p.skin, roughness: 0.5 });
    const hairMat = new T.MeshStandardMaterial({ color: p.hair, roughness: 0.65 });
    const goldMat = new T.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.65 });
    const eyeMat = new T.MeshBasicMaterial({ color: 0x111827 });
    const whiteMat = new T.MeshBasicMaterial({ color: 0xffffff });
    const blushMat = new T.MeshBasicMaterial({ color: 0xfb7185 });

    // Royal golden halo ring on ground for King & Queen
    if (category === 'king' || category === 'queen') {
      const aura = new T.Mesh(
        new T.RingGeometry(0.68, 0.88, 24),
        new T.MeshBasicMaterial({ color: 0xfacc15, side: T.DoubleSide, transparent: true, opacity: 0.8 })
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.04;
      g.add(aura);
    }

    // Stubby cute bouncy feet
    const footGeo = new T.SphereGeometry(0.15, 10, 10);
    const bootMat = new T.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.7 });
    const leftLeg = new T.Mesh(footGeo, bootMat);
    leftLeg.scale.set(1.0, 0.7, 1.3);
    leftLeg.position.set(-0.22, 0.14, 0.04);
    const rightLeg = leftLeg.clone();
    rightLeg.position.x = 0.22;
    g.add(leftLeg, rightLeg);

    // Chubby round Eggy-Party "Vô Tri" bean body!
    const bean = new T.Mesh(new T.SphereGeometry(0.58, 18, 16), robeMat);
    bean.scale.set(1.0, 1.18, 0.96);
    bean.position.y = 0.88;
    bean.castShadow = true;
    g.add(bean);

    // Simple bold waist belt
    const belt = new T.Mesh(new T.TorusGeometry(0.54, 0.065, 8, 20), sashMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 0.72;
    g.add(belt);

    // Stubby little toy arms
    const armGeo = new T.SphereGeometry(0.14, 10, 10);
    const lArm = new T.Mesh(armGeo, robeMat);
    lArm.scale.set(0.85, 1.3, 0.85);
    lArm.position.set(-0.58, 0.84, 0.1);
    lArm.rotation.z = 0.45;
    const rArm = lArm.clone();
    rArm.position.x = 0.58;
    rArm.rotation.z = -0.45;
    g.add(lArm, rArm);

    // Cute round face patch on upper front of the bean
    const face = new T.Mesh(new T.SphereGeometry(0.42, 16, 14), skinMat);
    face.scale.set(1.02, 0.92, 0.65);
    face.position.set(0, 1.18, 0.34);
    g.add(face);

    // Goofy big "Vô Tri" eyes + white shine dots + rosy cheeks
    const eyeSize = category === 'princess' || category === 'soldier' ? 0.075 : 0.06;
    const eyeGeo = new T.SphereGeometry(eyeSize, 10, 10);
    const lEye = new T.Mesh(eyeGeo, eyeMat);
    lEye.position.set(-0.15, 1.22, 0.59);
    const rEye = new T.Mesh(eyeGeo, eyeMat);
    rEye.position.set(0.15, 1.22, 0.59);

    const shineGeo = new T.SphereGeometry(0.022, 6, 6);
    const lShine = new T.Mesh(shineGeo, whiteMat);
    lShine.position.set(-0.13, 1.24, 0.64);
    const rShine = new T.Mesh(shineGeo, whiteMat);
    rShine.position.set(0.17, 1.24, 0.64);

    const blushGeo = new T.SphereGeometry(0.055, 8, 8);
    const lBlush = new T.Mesh(blushGeo, blushMat);
    lBlush.scale.set(1.3, 0.65, 0.35);
    lBlush.position.set(-0.25, 1.12, 0.55);
    const rBlush = lBlush.clone();
    rBlush.position.x = 0.25;

    // Silly tiny "o" or flat deadpan mouth
    const mouth = new T.Mesh(
      category === 'soldier' || category === 'commoner'
        ? new T.TorusGeometry(0.045, 0.014, 6, 12)
        : new T.BoxGeometry(0.11, 0.024, 0.02),
      eyeMat
    );
    mouth.position.set(0, 1.1, 0.61);
    g.add(lEye, rEye, lShine, rShine, lBlush, rBlush, mouth);

    // Funny thick angry eyebrows for General (Quan Võ) / cute mustache for Civil Official (Quan Văn)
    if (category === 'military') {
      const browGeo = new T.BoxGeometry(0.14, 0.036, 0.03);
      const lb = new T.Mesh(browGeo, hairMat);
      lb.position.set(-0.14, 1.32, 0.6);
      lb.rotation.z = -0.35;
      const rb = new T.Mesh(browGeo, hairMat);
      rb.position.set(0.14, 1.32, 0.6);
      rb.rotation.z = 0.35;
      g.add(lb, rb);
    } else if (category === 'civil') {
      const stacheGeo = new T.BoxGeometry(0.12, 0.025, 0.025);
      const ls = new T.Mesh(stacheGeo, hairMat);
      ls.position.set(-0.07, 1.12, 0.62);
      ls.rotation.z = 0.25;
      const rs = new T.Mesh(stacheGeo, hairMat);
      rs.position.set(0.07, 1.12, 0.62);
      rs.rotation.z = -0.25;
      g.add(ls, rs);
    }

    // ===== OVERSIZED UNMISTAKABLE HATS & PROPS (1 ICONIC SILHOUETTE PER RANK!) =====
    if (category === 'king') {
      // Oversized flat Mũ Bình Thiên with chunky gold beads
      const cap = new T.Mesh(new T.CylinderGeometry(0.32, 0.36, 0.18, 14), hairMat);
      cap.position.set(0, 1.62, 0);
      const board = new T.Mesh(new T.BoxGeometry(0.95, 0.09, 0.56), goldMat);
      board.position.set(0, 1.74, 0);
      g.add(cap, board);
      for (let i = -2; i <= 2; i++) {
        const bead = new T.Mesh(new T.SphereGeometry(0.045, 8, 8), goldMat);
        bead.position.set(i * 0.16, 1.56, 0.27);
        g.add(bead);
      }
    } else if (category === 'queen') {
      // Big chunky gold Phượng Quan crown
      const crown = new T.Mesh(new T.ConeGeometry(0.38, 0.44, 6), goldMat);
      crown.position.set(0, 1.74, 0);
      const gem = new T.Mesh(new T.SphereGeometry(0.1, 10, 10), new T.MeshBasicMaterial({ color: 0xef4444 }));
      gem.position.set(0, 1.68, 0.26);
      g.add(crown, gem);
    } else if (category === 'prince') {
      // Cute round bun + oversized gold hairpin
      const bun = new T.Mesh(new T.SphereGeometry(0.2, 12, 12), hairMat);
      bun.position.set(0, 1.66, 0);
      const pin = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.78, 8), goldMat);
      pin.rotation.z = Math.PI / 2;
      pin.position.set(0, 1.68, 0);
      g.add(bun, pin);
    } else if (category === 'princess') {
      // Twin big round buns + bright pink-yellow flowers
      const bunGeo = new T.SphereGeometry(0.2, 12, 12);
      const lb = new T.Mesh(bunGeo, hairMat);
      lb.position.set(-0.42, 1.54, 0);
      const rb = lb.clone();
      rb.position.x = 0.42;
      const flGeo = new T.SphereGeometry(0.1, 8, 8);
      const flMat = new T.MeshBasicMaterial({ color: 0xfef08a });
      const lf = new T.Mesh(flGeo, flMat);
      lf.position.set(-0.44, 1.58, 0.15);
      const rf = lf.clone();
      rf.position.x = 0.44;
      g.add(lb, rb, lf, rf);
    } else if (category === 'civil') {
      // Comically WIDE black Mũ Cánh Chuồn + mint jade tablet!
      const hatMat = new T.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });
      const hat = new T.Mesh(new T.CylinderGeometry(0.28, 0.34, 0.32, 12), hatMat);
      hat.position.set(0, 1.68, 0);
      const wings = new T.Mesh(new T.BoxGeometry(1.55, 0.08, 0.18), hatMat);
      wings.position.set(0, 1.66, -0.02);
      const tablet = new T.Mesh(new T.BoxGeometry(0.15, 0.44, 0.04), new T.MeshStandardMaterial({ color: 0x6ee7b7, roughness: 0.2 }));
      tablet.position.set(0.32, 0.85, 0.52);
      tablet.rotation.x = -0.2;
      g.add(hat, wings, tablet);
    } else if (category === 'military') {
      // Chunky gold helmet + big fluffy red plume + stubby cute spear
      const helm = new T.Mesh(new T.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), goldMat);
      helm.position.set(0, 1.48, 0);
      const plume = new T.Mesh(new T.ConeGeometry(0.14, 0.48, 8), new T.MeshBasicMaterial({ color: 0xef4444 }));
      plume.position.set(0, 2.04, 0);
      const pole = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 1.85, 8), goldMat);
      pole.position.set(0.66, 1.05, 0.16);
      const tip = new T.Mesh(new T.ConeGeometry(0.12, 0.36, 4), new T.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7 }));
      tip.position.set(0.66, 2.08, 0.16);
      g.add(helm, plume, pole, tip);
    } else if (category === 'soldier') {
      // Oversized conical iron guard hat + cute round wooden shield
      const helm = new T.Mesh(new T.ConeGeometry(0.56, 0.34, 14), new T.MeshStandardMaterial({ color: 0x64748b, metalness: 0.55 }));
      helm.position.set(0, 1.68, 0);
      const shield = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 0.06, 14), trimMat);
      shield.rotation.x = Math.PI / 2;
      shield.position.set(-0.56, 0.82, 0.3);
      g.add(helm, shield);
    } else {
      // Giant goofy woven straw cone hat for Thường Dân!
      const straw = new T.Mesh(new T.ConeGeometry(0.68, 0.34, 16), new T.MeshStandardMaterial({ color: 0xeab308, roughness: 0.85 }));
      straw.position.set(0, 1.68, 0);
      g.add(straw);
    }

    return { group: g, legs: [leftLeg, rightLeg] };
  }

  // ===== 3D PALACE ARCHITECTURE HELPERS =====
  function buildPagodaRoof(width, depth, height, color) {
    const T = window.THREE;
    const roofGroup = new T.Group();
    const mat = new T.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.35 });
    const main = new T.Mesh(new T.ConeGeometry(Math.max(width, depth) * 0.72, height, 4), mat);
    main.rotation.y = Math.PI / 4;
    main.scale.set(width / Math.max(width, depth), 1, depth / Math.max(width, depth));
    main.castShadow = true;
    roofGroup.add(main);
    return roofGroup;
  }

  function buildPalaceBuilding(opts) {
    const T = window.THREE;
    const g = new T.Group();
    const { w = 7, d = 5, h = 3.2, roofColor = 0xf59e0b, wallColor = 0xb91c1c, tiers = 2, baseH = 0.8 } = opts;

    // White marble terrace base
    const base = new T.Mesh(
      new T.BoxGeometry(w + 2.4, baseH, d + 2.4),
      new T.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.75 })
    );
    base.position.y = baseH / 2;
    base.receiveShadow = true;
    base.castShadow = true;
    g.add(base);

    // Main crimson hall walls
    const hall = new T.Mesh(
      new T.BoxGeometry(w, h, d),
      new T.MeshStandardMaterial({ color: wallColor, roughness: 0.65 })
    );
    hall.position.y = baseH + h / 2;
    hall.castShadow = true;
    hall.receiveShadow = true;
    g.add(hall);

    // Glowing golden windows on front
    const winMat = new T.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.6,
      roughness: 0.2,
    });
    const winCount = Math.max(2, Math.floor(w / 2.2));
    for (let i = 0; i < winCount; i++) {
      const wx = -w * 0.34 + (i / Math.max(1, winCount - 1)) * (w * 0.68);
      const win = new T.Mesh(new T.PlaneGeometry(0.95, 1.35), winMat);
      win.position.set(wx, baseH + h * 0.5, d / 2 + 0.03);
      g.add(win);
    }

    // Tiered roofs
    let curY = baseH + h;
    for (let t = 0; t < tiers; t++) {
      const scale = 1 - t * 0.28;
      const rw = (w + 2.4) * scale;
      const rd = (d + 2.4) * scale;
      const rh = 2.0 * scale;
      const roof = buildPagodaRoof(rw, rd, rh, roofColor);
      roof.position.y = curY + rh / 2 - 0.1;
      g.add(roof);
      if (t < tiers - 1) {
        const upper = new T.Mesh(
          new T.BoxGeometry(w * 0.68, h * 0.55, d * 0.68),
          new T.MeshStandardMaterial({ color: wallColor, roughness: 0.65 })
        );
        upper.position.y = curY + rh * 0.65;
        upper.castShadow = true;
        g.add(upper);
        curY += rh * 0.85;
      }
    }

    return g;
  }

  function buildCherryTree(x, y, z, scale = 1) {
    const T = window.THREE;
    const g = new T.Group();
    const trunk = new T.Mesh(
      new T.CylinderGeometry(0.14 * scale, 0.24 * scale, 1.9 * scale, 7),
      new T.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 })
    );
    trunk.position.y = 0.95 * scale;
    trunk.castShadow = true;
    g.add(trunk);

    const pinkMat = new T.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.75 });
    const darkPinkMat = new T.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.8 });
    const c1 = new T.Mesh(new T.DodecahedronGeometry(1.15 * scale, 1), pinkMat);
    c1.position.set(0, 2.2 * scale, 0);
    c1.castShadow = true;
    const c2 = new T.Mesh(new T.DodecahedronGeometry(0.85 * scale, 1), darkPinkMat);
    c2.position.set(0.75 * scale, 1.95 * scale, 0.35 * scale);
    const c3 = new T.Mesh(new T.DodecahedronGeometry(0.8 * scale, 1), pinkMat);
    c3.position.set(-0.7 * scale, 1.85 * scale, -0.3 * scale);
    g.add(c1, c2, c3);
    g.position.set(x, y, z);
    return g;
  }

  function buildPineTree(x, y, z, scale = 1) {
    const T = window.THREE;
    const g = new T.Group();
    const trunk = new T.Mesh(
      new T.CylinderGeometry(0.12 * scale, 0.22 * scale, 1.5 * scale, 6),
      new T.MeshStandardMaterial({ color: 0x4a2f1d, roughness: 0.9 })
    );
    trunk.position.y = 0.75 * scale;
    g.add(trunk);
    const leafMat = new T.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 });
    for (let i = 0; i < 3; i++) {
      const cone = new T.Mesh(new T.ConeGeometry((1.2 - i * 0.28) * scale, 1.45 * scale, 7), leafMat);
      cone.position.y = (1.6 + i * 0.85) * scale;
      cone.castShadow = true;
      g.add(cone);
    }
    g.position.set(x, y, z);
    return g;
  }

  function registerLandmark(loc, group, labelOffset) {
    group.userData.loc = loc;
    group.traverse((child) => {
      if (child.isMesh) child.userData.loc = loc;
    });
    scene.add(group);
    const worldPos = new window.THREE.Vector3(
      group.position.x + (labelOffset?.x || 0),
      group.position.y + (labelOffset?.y || 6.5),
      group.position.z + (labelOffset?.z || 0)
    );
    landmarkMeshes.push({ loc, group, worldPos });
  }

  function buildKingdomWorld() {
    const T = window.THREE;

    // 1. Main Emerald Ground Island
    const ground = new T.Mesh(
      new T.CylinderGeometry(44, 48, 3, 40),
      new T.MeshStandardMaterial({ color: 0x3f7d45, roughness: 0.92 })
    );
    ground.position.y = -1.5;
    ground.receiveShadow = true;
    scene.add(ground);

    // 2. Shimmering Jade River / Sea Plane
    waterMesh = new T.Mesh(
      new T.CylinderGeometry(75, 75, 0.5, 48),
      new T.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.2, metalness: 0.35, transparent: true, opacity: 0.82 })
    );
    waterMesh.position.y = -0.32;
    scene.add(waterMesh);

    // Inner winding jade canal
    const canal = new T.Mesh(
      new T.RingGeometry(11.5, 14.5, 32, 1, 0, Math.PI * 1.15),
      new T.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.18, metalness: 0.4 })
    );
    canal.rotation.x = -Math.PI / 2;
    canal.position.set(-2, 0.04, 3);
    scene.add(canal);

    // 3. Surrounding Misty Mountain Ring
    const mtnMat = new T.MeshStandardMaterial({ color: 0x2d5a46, roughness: 0.95 });
    const mtnPositions = [
      [-36, 0, -28, 16, 18], [-18, 0, -38, 18, 22], [18, 0, -38, 17, 21],
      [36, 0, -26, 15, 19], [-40, 0, 8, 14, 15], [40, 0, 12, 14, 16],
    ];
    mtnPositions.forEach(([x, y, z, r, h]) => {
      const m = new T.Mesh(new T.ConeGeometry(r, h, 7), mtnMat);
      m.position.set(x, h / 2 - 2, z);
      scene.add(m);
    });

    // 4. Elevated Royal Marble Plateau + Grand Staircase
    const plateau = new T.Mesh(
      new T.BoxGeometry(22, 3.2, 16),
      new T.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.8 })
    );
    plateau.position.set(0, 1.6, -16);
    plateau.receiveShadow = true;
    scene.add(plateau);

    for (let s = 0; s < 5; s++) {
      const step = new T.Mesh(
        new T.BoxGeometry(6.2, 0.65, 1.2),
        new T.MeshStandardMaterial({ color: 0xf5f5f4, roughness: 0.7 })
      );
      step.position.set(0, 0.32 + s * 0.62, -3.5 - s * 1.05);
      step.receiveShadow = true;
      scene.add(step);
    }

    // ===== LANDMARK 1: THÁI HÒA ĐIỆN (ROYAL PALACE) =====
    const palace = buildPalaceBuilding({ w: 11, d: 7, h: 3.8, roofColor: 0xf59e0b, wallColor: 0x991b1b, tiers: 3, baseH: 1.0 });
    palace.position.set(0, 3.2, -16);
    registerLandmark('royal', palace, { y: 9.2 });

    // ===== LANDMARK 2: VĂN HOA ĐIỆN (10 QUAN VĂN) =====
    const civil = buildPalaceBuilding({ w: 7.5, d: 5.5, h: 2.8, roofColor: 0x1d4ed8, wallColor: 0x7f1d1d, tiers: 2, baseH: 0.7 });
    civil.position.set(-19, 0.4, -7);
    civil.rotation.y = 0.28;
    registerLandmark('civil', civil, { y: 6.8 });

    // ===== LANDMARK 3: VÕ ANH ĐIỆN (10 QUAN VÕ & LÔI ĐÀI) =====
    const military = new T.Group();
    const fortWallMat = new T.MeshStandardMaterial({ color: 0x78716c, roughness: 0.9 });
    const fortFloor = new T.Mesh(new T.BoxGeometry(11, 0.8, 9), fortWallMat);
    fortFloor.position.y = 0.4;
    fortFloor.receiveShadow = true;
    military.add(fortFloor);
    const keep = buildPalaceBuilding({ w: 6.2, d: 4.4, h: 2.6, roofColor: 0xb91c1c, wallColor: 0x44403c, tiers: 2, baseH: 0.6 });
    keep.position.set(0, 0.8, -1.6);
    military.add(keep);
    // War banners
    [-4.2, 4.2].forEach((bx) => {
      const pole = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 4.5, 6), new T.MeshStandardMaterial({ color: 0x78350f }));
      pole.position.set(bx, 3.0, 3.2);
      const flag = new T.Mesh(new T.PlaneGeometry(1.5, 1.0), new T.MeshStandardMaterial({ color: 0xdc2626, side: T.DoubleSide }));
      flag.position.set(bx + 0.75, 4.5, 3.2);
      animatedBanners.push(flag);
      military.add(pole, flag);
    });
    military.position.set(19, 0.4, -7);
    military.rotation.y = -0.28;
    registerLandmark('military', military, { y: 7.0 });

    // ===== LANDMARK 4: HOA VIÊN PHỦ ĐỆ (GIA TỘC) =====
    const garden = new T.Group();
    const pond = new T.Mesh(
      new T.CylinderGeometry(5.5, 5.5, 0.2, 24),
      new T.MeshStandardMaterial({ color: 0x2dd4bf, roughness: 0.2, metalness: 0.3 })
    );
    pond.position.y = 0.1;
    garden.add(pond);
    const gazebo = buildPalaceBuilding({ w: 4.2, d: 4.2, h: 2.4, roofColor: 0x059669, wallColor: 0xbe123c, tiers: 2, baseH: 0.5 });
    gazebo.position.set(0, 0.2, 0);
    garden.add(gazebo);
    garden.position.set(-17, 0, 11);
    registerLandmark('family', garden, { y: 6.2 });

    // ===== LANDMARK 5: THÁP MẬT THẤT (MƯU KẾ & THÁNH CHỈ) =====
    const pagoda = new T.Group();
    const darkWall = new T.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.6 });
    let py = 0.5;
    for (let i = 0; i < 5; i++) {
      const s = 1 - i * 0.14;
      const body = new T.Mesh(new T.CylinderGeometry(2.2 * s, 2.4 * s, 1.5, 8), darkWall);
      body.position.y = py + 0.75;
      body.castShadow = true;
      const roof = buildPagodaRoof(5.6 * s, 5.6 * s, 1.05, 0x7c3aed);
      roof.position.y = py + 1.65;
      pagoda.add(body, roof);
      py += 1.85;
    }
    pagoda.position.set(19, 0.2, 11);
    registerLandmark('schemes', pagoda, { y: 10.6 });

    // ===== LANDMARK 6: QUẢNG TRƯỜNG KINH THÀNH (NHIỆM VỤ) =====
    const square = new T.Group();
    const plaza = new T.Mesh(
      new T.BoxGeometry(14, 0.45, 11),
      new T.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 })
    );
    plaza.position.y = 0.22;
    plaza.receiveShadow = true;
    square.add(plaza);
    const gate = buildPalaceBuilding({ w: 6.5, d: 3.2, h: 2.6, roofColor: 0xd97706, wallColor: 0x991b1b, tiers: 1, baseH: 0.5 });
    gate.position.set(0, 0.45, 4.2);
    square.add(gate);
    // Cute market stalls
    [-4.2, 4.2].forEach((sx) => {
      const stall = new T.Mesh(new T.BoxGeometry(2.6, 1.4, 2.2), new T.MeshStandardMaterial({ color: 0xb45309 }));
      stall.position.set(sx, 1.15, -1.2);
      const canopy = new T.Mesh(new T.ConeGeometry(2.1, 0.9, 4), new T.MeshStandardMaterial({ color: 0xef4444 }));
      canopy.rotation.y = Math.PI / 4;
      canopy.position.set(sx, 2.25, -1.2);
      square.add(stall, canopy);
    });
    square.position.set(0, 0, 12.5);
    registerLandmark('square', square, { y: 6.0 });

    // 5. Cherry Blossom & Pine Trees around the kingdom
    [
      [-12, 0, -13, 1.1], [-24, 0, -2, 1.0], [-14, 0, 3, 1.15],
      [-23, 0, 15, 1.0], [-10, 0, 17, 0.95], [11, 0, -13, 1.1],
      [13, 0, 4, 1.0],
    ].forEach(([x, y, z, s]) => scene.add(buildCherryTree(x, y, z, s)));

    [
      [-26, 0, -15, 1.2], [27, 0, -14, 1.25], [26, 0, 4, 1.1],
      [25, 0, 17, 1.2], [-27, 0, 5, 1.1], [12, 0, 18, 1.05],
    ].forEach(([x, y, z, s]) => scene.add(buildPineTree(x, y, z, s)));

    // 6. Sun, Moon, Stars, Daytime Petals, Night Lanterns & Warm PointLights
    sunMesh = new T.Mesh(
      new T.SphereGeometry(4.2, 20, 20),
      new T.MeshBasicMaterial({ color: 0xfef08a })
    );
    sunMesh.position.set(34, 34, -46);
    scene.add(sunMesh);

    moonMesh = new T.Mesh(
      new T.SphereGeometry(3.6, 20, 20),
      new T.MeshBasicMaterial({ color: 0xfde68a })
    );
    moonMesh.position.set(-32, 32, -46);
    scene.add(moonMesh);

    const starPos = [];
    for (let i = 0; i < 320; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.random() * Math.PI * 0.42;
      const r = 82;
      starPos.push(r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) + 6, r * Math.sin(ph) * Math.sin(th));
    }
    const starGeo = new T.BufferGeometry();
    starGeo.setAttribute('position', new T.Float32BufferAttribute(starPos, 3));
    starField = new T.Points(starGeo, new T.PointsMaterial({ color: 0xfef9c3, size: 0.75, transparent: true, opacity: 0.9 }));
    scene.add(starField);

    // Floating Daytime Cherry Blossom Petals
    petalGroup = new T.Group();
    const petalMat = new T.MeshBasicMaterial({ color: 0xf9a8d4, side: T.DoubleSide });
    const petalGeo = new T.PlaneGeometry(0.32, 0.22);
    for (let i = 0; i < 55; i++) {
      const p = new T.Mesh(petalGeo, petalMat);
      p.position.set((Math.random() - 0.5) * 58, 2 + Math.random() * 18, (Math.random() - 0.5) * 48);
      p.userData = { speed: 0.7 + Math.random() * 0.9, drift: (Math.random() - 0.5) * 1.2 };
      petalGroup.add(p);
    }
    scene.add(petalGroup);

    // Night Lanterns & Warm Palace PointLights
    nightLightsGroup = new T.Group();
    const lanternMat = new T.MeshBasicMaterial({ color: 0xfb7185 });
    const lightSpots = [
      [0, 7.5, -12, 0xf59e0b, 2.8, 24],
      [-19, 4.5, -4, 0xfbbf24, 2.0, 18],
      [19, 4.5, -4, 0xf97316, 2.2, 18],
      [-17, 3.8, 12, 0x34d399, 1.8, 16],
      [19, 6.5, 11, 0xa855f7, 2.4, 20],
      [0, 4.2, 13, 0xf59e0b, 2.6, 22],
    ];
    lightSpots.forEach(([x, y, z, col, intensity, dist]) => {
      const pt = new T.PointLight(col, intensity, dist);
      pt.position.set(x, y, z);
      nightLightsGroup.add(pt);
      const lan = new T.Mesh(new T.SphereGeometry(0.42, 10, 10), lanternMat);
      lan.position.set(x, y + 0.6, z);
      nightLightsGroup.add(lan);
    });
    scene.add(nightLightsGroup);
  }

  function applySkyMode(mode) {
    currentSky = mode || 'day';
    if (!scene) return;
    const T = window.THREE;

    if (currentSky === 'day') {
      scene.background = new T.Color(0x6ec3f4);
      scene.fog = new T.FogExp2(0x9bd7f7, 0.0062);
      hemiLight.color.setHex(0xffffff);
      hemiLight.groundColor.setHex(0x4d7c0f);
      hemiLight.intensity = 1.05;
      dirLight.color.setHex(0xfffbeb);
      dirLight.intensity = 1.45;
      dirLight.position.set(28, 36, 22);
      sunMesh.visible = true;
      moonMesh.visible = false;
      starField.visible = false;
      petalGroup.visible = true;
      nightLightsGroup.visible = false;
    } else if (currentSky === 'dawn') {
      scene.background = new T.Color(0xf472b6);
      scene.fog = new T.FogExp2(0xfda4af, 0.0075);
      hemiLight.color.setHex(0xfef08a);
      hemiLight.groundColor.setHex(0x4c1d95);
      hemiLight.intensity = 0.85;
      dirLight.color.setHex(0xfdba74);
      dirLight.intensity = 1.15;
      dirLight.position.set(34, 18, 12);
      sunMesh.visible = true;
      moonMesh.visible = false;
      starField.visible = true;
      petalGroup.visible = true;
      nightLightsGroup.visible = true;
    } else if (currentSky === 'sunset') {
      scene.background = new T.Color(0xc2410c);
      scene.fog = new T.FogExp2(0x9a3412, 0.0085);
      hemiLight.color.setHex(0xfb923c);
      hemiLight.groundColor.setHex(0x1e1b4b);
      hemiLight.intensity = 0.72;
      dirLight.color.setHex(0xf97316);
      dirLight.intensity = 1.25;
      dirLight.position.set(-34, 15, 16);
      sunMesh.visible = true;
      moonMesh.visible = false;
      starField.visible = true;
      petalGroup.visible = false;
      nightLightsGroup.visible = true;
    } else {
      // NIGHT
      scene.background = new T.Color(0x070d24);
      scene.fog = new T.FogExp2(0x0b1536, 0.0078);
      hemiLight.color.setHex(0x6366f1);
      hemiLight.groundColor.setHex(0x0f172a);
      hemiLight.intensity = 0.55;
      dirLight.color.setHex(0xbae6fd);
      dirLight.intensity = 0.65;
      dirLight.position.set(-28, 32, -24);
      sunMesh.visible = false;
      moonMesh.visible = true;
      starField.visible = true;
      petalGroup.visible = false;
      nightLightsGroup.visible = true;
    }
  }

  function syncCitizens(citizensList) {
    if (!scene || !Array.isArray(citizensList)) return;
    const activeIds = new Set();
    const labelsLayer = document.getElementById('kd3dCitizenLabels');

    citizensList.slice(0, 16).forEach((c, idx) => {
      activeIds.add(c.clientId);
      const roleCat = getRoleCategory(c.role, c.tier);
      let actor = citizenActors.get(c.clientId);

      if (actor && actor.roleCat !== roleCat) {
        scene.remove(actor.group);
        actor.labelEl?.remove();
        citizenActors.delete(c.clientId);
        actor = null;
      }

      if (!actor) {
        const built = build3DCharacter(roleCat);
        built.group.scale.setScalar(1.15);

        let bx = (idx % 5 - 2) * 3.2;
        let by = 0.45;
        let bz = 11.5 + (idx % 3) * 1.4;
        if (roleCat === 'king' || roleCat === 'queen' || roleCat === 'prince' || roleCat === 'princess') {
          bx = (idx % 3 - 1) * 3.8;
          by = 3.2;
          bz = -10.5;
        } else if (roleCat === 'civil') {
          bx = -17 + (idx % 3) * 2.2;
          by = 0.45;
          bz = -3.2;
        } else if (roleCat === 'military') {
          bx = 17 - (idx % 3) * 2.2;
          by = 0.45;
          bz = -3.2;
        }
        built.group.position.set(bx, by, bz);
        scene.add(built.group);

        let labelEl = null;
        if (labelsLayer) {
          labelEl = document.createElement('div');
          labelEl.className = `kd-3d-citizen-tag tier-${c.tier || 0}`;
          labelEl.textContent = `${c.rankIcon} ${c.name}`;
          labelsLayer.appendChild(labelEl);
        }

        actor = {
          group: built.group,
          legs: built.legs,
          basePos: { x: bx, y: by, z: bz },
          angle: Math.random() * Math.PI * 2,
          speed: 0.75 + Math.random() * 0.45,
          labelEl,
          roleCat,
        };
        citizenActors.set(c.clientId, actor);
      } else if (actor.labelEl) {
        actor.labelEl.textContent = `${c.rankIcon} ${c.name}`;
      }
    });

    for (const [cid, actor] of citizenActors.entries()) {
      if (!activeIds.has(cid)) {
        scene.remove(actor.group);
        actor.labelEl?.remove();
        citizenActors.delete(cid);
      }
    }
  }

  function focusLocation(loc) {
    const found = landmarkMeshes.find((m) => m.loc === loc);
    if (!found) return;
    desiredTarget.x = found.group.position.x * 0.72;
    desiredTarget.y = found.group.position.y + 1.5;
    desiredTarget.z = found.group.position.z * 0.72;
    desiredRadius = 34;
  }

  function resetCamera() {
    desiredTarget.x = 0;
    desiredTarget.y = 1.5;
    desiredTarget.z = 0;
    desiredRadius = 48;
  }

  function projectLabels() {
    if (!camera || !containerEl) return;
    const w = containerEl.clientWidth;
    const h = containerEl.clientHeight;
    if (!w || !h) return;

    const proj = new window.THREE.Vector3();

    // Update 6 landmark plaques projected from 3D world space!
    landmarkMeshes.forEach(({ loc, worldPos }) => {
      const btn = containerEl.querySelector(`.kd-hotspot[data-loc="${loc}"]`);
      if (!btn) return;
      proj.copy(worldPos).project(camera);
      if (proj.z > 1) {
        btn.style.opacity = '0';
        return;
      }
      const x = (proj.x * 0.5 + 0.5) * w;
      const y = (-proj.y * 0.5 + 0.5) * h;
      btn.style.opacity = '1';
      btn.style.left = `${x.toFixed(1)}px`;
      btn.style.top = `${y.toFixed(1)}px`;
    });

    // Update floating 3D citizen nameplates
    citizenActors.forEach((actor) => {
      if (!actor.labelEl) return;
      proj.set(actor.group.position.x, actor.group.position.y + 2.8, actor.group.position.z).project(camera);
      if (proj.z > 1) {
        actor.labelEl.style.opacity = '0';
        return;
      }
      const x = (proj.x * 0.5 + 0.5) * w;
      const y = (-proj.y * 0.5 + 0.5) * h;
      actor.labelEl.style.opacity = '1';
      actor.labelEl.style.left = `${x.toFixed(1)}px`;
      actor.labelEl.style.top = `${y.toFixed(1)}px`;
    });
  }

  function animate() {
    animationId = requestAnimationFrame(animate);
    if (!renderer || !scene || !camera) return;
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;

    // Smooth camera lerp
    camTarget.x += (desiredTarget.x - camTarget.x) * Math.min(1, dt * 4.5);
    camTarget.y += (desiredTarget.y - camTarget.y) * Math.min(1, dt * 4.5);
    camTarget.z += (desiredTarget.z - camTarget.z) * Math.min(1, dt * 4.5);
    camRadius += (desiredRadius - camRadius) * Math.min(1, dt * 4.5);

    camera.position.set(
      camTarget.x + camRadius * Math.sin(camTheta) * Math.cos(camPhi),
      camTarget.y + camRadius * Math.sin(camPhi),
      camTarget.z + camRadius * Math.cos(camTheta) * Math.cos(camPhi)
    );
    camera.lookAt(camTarget.x, camTarget.y, camTarget.z);

    // Subtle water bob
    if (waterMesh) waterMesh.position.y = -0.32 + Math.sin(t * 1.4) * 0.04;

    // Banners waving
    animatedBanners.forEach((flag, i) => {
      flag.rotation.y = Math.sin(t * 3.5 + i) * 0.25;
    });

    // Cherry blossom petals falling
    if (petalGroup && petalGroup.visible) {
      petalGroup.children.forEach((p) => {
        p.position.y -= dt * p.userData.speed;
        p.position.x += Math.sin(t + p.userData.drift) * dt * 0.6;
        p.rotation.x += dt * 1.4;
        p.rotation.z += dt * 1.1;
        if (p.position.y < 0.2) p.position.y = 18 + Math.random() * 4;
      });
    }

    // 3D Citizens strolling smoothly
    citizenActors.forEach((actor) => {
      actor.angle += dt * 0.45 * actor.speed;
      const nx = actor.basePos.x + Math.cos(actor.angle) * 2.4;
      const nz = actor.basePos.z + Math.sin(actor.angle) * 1.8;
      const dx = nx - actor.group.position.x;
      const dz = nz - actor.group.position.z;
      actor.group.position.set(nx, actor.basePos.y, nz);
      actor.group.rotation.y = Math.atan2(dx, dz);
      const walk = Math.sin(t * 7 * actor.speed) * 0.35;
      actor.legs[0].rotation.x = walk;
      actor.legs[1].rotation.x = -walk;
    });

    renderer.render(scene, camera);
    projectLabels();
  }

  function handleResize() {
    if (!renderer || !camera || !containerEl) return;
    const w = containerEl.clientWidth || window.innerWidth;
    const h = containerEl.clientHeight || window.innerHeight - 60;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function mount(containerId, { onSelectLocation } = {}) {
    if (!window.THREE) return false;
    containerEl = document.getElementById(containerId);
    if (!containerEl) return false;
    if (typeof onSelectLocation === 'function') onSelectLocationCb = onSelectLocation;

    if (isMounted) {
      handleResize();
      return true;
    }

    const T = window.THREE;
    clock = new T.Clock();
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(45, (containerEl.clientWidth || 1280) / (containerEl.clientHeight || 720), 0.5, 220);

    renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.domElement.className = 'kd-3d-canvas';

    const mountPoint = document.getElementById('kd3dCanvasMount') || containerEl;
    mountPoint.innerHTML = '';
    mountPoint.appendChild(renderer.domElement);

    hemiLight = new T.HemisphereLight(0xffffff, 0x4d7c0f, 1.0);
    scene.add(hemiLight);

    dirLight = new T.DirectionalLight(0xfffbeb, 1.4);
    dirLight.position.set(28, 36, 22);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.left = -38;
    dirLight.shadow.camera.right = 38;
    dirLight.shadow.camera.top = 38;
    dirLight.shadow.camera.bottom = -38;
    scene.add(dirLight);

    raycaster = new T.Raycaster();
    pointer = new T.Vector2();

    buildKingdomWorld();
    applySkyMode(currentSky);
    handleResize();

    // Pointer Orbit + Click-to-select 3D Palace
    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', (e) => {
      isDragging = true;
      dragMoved = false;
      prevMouse = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - prevMouse.x;
      const dy = e.clientY - prevMouse.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragMoved = true;
      camTheta -= dx * 0.006;
      camPhi = Math.max(0.24, Math.min(1.22, camPhi + dy * 0.005));
      prevMouse = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('pointerup', (e) => {
      if (!isDragging) return;
      isDragging = false;
      if (!dragMoved && e.target === canvas) {
        const rect = canvas.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(
          landmarkMeshes.map((m) => m.group),
          true
        );
        if (hits.length > 0 && hits[0].object.userData.loc) {
          const loc = hits[0].object.userData.loc;
          focusLocation(loc);
          onSelectLocationCb(loc);
        }
      }
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        desiredRadius = Math.max(20, Math.min(68, desiredRadius + e.deltaY * 0.03));
      },
      { passive: false }
    );

    window.addEventListener('resize', handleResize);
    isMounted = true;
    animate();
    return true;
  }

  // ===== 3D CHARACTER TURNTABLE PREVIEW (FOR REFERENCE GALLERY MODAL) =====
  function showCharacterTurntable(canvasHostId, category) {
    if (!window.THREE) return;
    const host = document.getElementById(canvasHostId);
    if (!host) return;
    const T = window.THREE;

    if (!previewRenderer) {
      previewScene = new T.Scene();
      previewScene.background = new T.Color(0x111827);
      previewCamera = new T.PerspectiveCamera(36, 1, 0.1, 30);
      previewCamera.position.set(0, 1.55, 4.3);
      previewCamera.lookAt(0, 1.15, 0);

      previewRenderer = new T.WebGLRenderer({ antialias: true });
      previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      previewRenderer.setSize(280, 280);
      host.innerHTML = '';
      host.appendChild(previewRenderer.domElement);

      previewScene.add(new T.HemisphereLight(0xffffff, 0x334155, 1.1));
      const key = new T.DirectionalLight(0xfffbeb, 1.5);
      key.position.set(3, 5, 4);
      previewScene.add(key);
      const rim = new T.DirectionalLight(0xfbbf24, 0.8);
      rim.position.set(-3, 3, -3);
      previewScene.add(rim);

      const pedestal = new T.Mesh(
        new T.CylinderGeometry(0.95, 1.1, 0.18, 24),
        new T.MeshStandardMaterial({ color: 0x334155, metalness: 0.4, roughness: 0.4 })
      );
      pedestal.position.y = -0.09;
      previewScene.add(pedestal);

      const spin = () => {
        previewAnimId = requestAnimationFrame(spin);
        if (previewCharGroup) previewCharGroup.rotation.y += 0.015;
        previewRenderer.render(previewScene, previewCamera);
      };
      spin();
    }

    if (previewCharGroup) previewScene.remove(previewCharGroup);
    const built = build3DCharacter(category);
    previewCharGroup = built.group;
    previewScene.add(previewCharGroup);
  }

  window.Kingdom3D = {
    mount,
    handleResize,
    applySkyMode,
    syncCitizens,
    focusLocation,
    resetCamera,
    showCharacterTurntable,
  };
})();
