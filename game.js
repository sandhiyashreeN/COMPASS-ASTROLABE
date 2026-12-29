(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const state = {
    width: 0,
    height: 0,
    dpr: 1,
    time: 0,
    lastTime: 0,
    mouseX: 0,
    mouseY: 0,
    hasMouse: false,
    isDragging: false,
    keys: { left: false, right: false, shift: false },
    needleAngle: 0,
    targetAngle: 0,
    needleVelocity: 0,
    needleAligned: false,
    isPlaying: false,
    oceanMotion: true,
    lanternGlow: true,
    level: 1,
    timerSeconds: 180,
    maxTimerSeconds: 180,
    pressure: 25,
    pressureNeedle: 25,
    lastActionTime: 0,
    starsAligned: 0,
    starsTotal: 3,
    activeRing: 0,
    rings: [],
    stars: [],
    targetStarIndex: 0,
    dualTargets: [],
    triangulatedAngle: null,
    activeLane: "A",
    laneAComplete: false,
    laneBComplete: false,
    feedback: { text: "", color: "#34d399", timer: 0 },
    storm: { x: -200, y: 0, radius: 150, active: false, vx: 65 },
    particles: [],
    lastTickAngle: 0,
    lastWarningTime: 0,
  };

  let audioCtx = null;
  let oceanGain = null;

  function ensureAudio() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }

  function startOceanAudio() {
    try {
      const ctxA = ensureAudio();
      if (oceanGain) return;
      const bufferSize = ctxA.sampleRate * 2;
      const buffer = ctxA.createBuffer(1, bufferSize, ctxA.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctxA.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;

      const filter = ctxA.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 320;

      oceanGain = ctxA.createGain();
      oceanGain.gain.value = 0.035;

      noise.connect(filter);
      filter.connect(oceanGain);
      oceanGain.connect(ctxA.destination);
      noise.start();
    } catch {
      // Ignore audio errors
    }
  }

  function playTone(type) {
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtx.state === "suspended") audioCtx.resume();

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (type === "success") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.09);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        osc.start(now);
        osc.stop(now + 0.28);
      } else if (type === "tick") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, now);
        gain.gain.setValueAtTime(0.03, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
        osc.start(now);
        osc.stop(now + 0.03);
      } else if (type === "warning") {
        osc.type = "square";
        osc.frequency.setValueAtTime(440, now);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.12);
      } else {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.linearRampToValueAtTime(120, now + 0.18);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
      }
    } catch {
      // Ignore audio errors if blocked by browser policy
    }
  }

  function spawnParticles(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 90;
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        life: 0.6 + Math.random() * 0.4,
        maxLife: 1.0,
        color,
        size: 2 + Math.random() * 2.5,
      });
    }
  }

  function showFeedback(text, isSuccess) {
    state.feedback.text = text;
    state.feedback.color = isSuccess ? "#34d399" : "#ef4444";
    state.feedback.timer = 1.4;
    playTone(isSuccess ? "success" : "error");
    spawnParticles(state.width * 0.5, state.height * 0.5, state.feedback.color, 16);
  }

  const STAR_NAMES = ["Polaris", "Sirius", "Vega", "Rigel", "Altair", "Aldebaran"];

  function initStars() {
    const count = state.level >= 2 ? 6 : 5;
    const tutorialDegs = [0, 90, 180, 270, 45];
    state.stars = [];
    for (let i = 0; i < count; i++) {
      const deg =
        state.level === 1
          ? tutorialDegs[i]
          : Math.floor((i * (360 / count) + 17 + Math.random() * 40) % 360);
      const angle = (deg * Math.PI) / 180;
      state.stars.push({
        name: STAR_NAMES[i % STAR_NAMES.length],
        deg,
        angle,
        identified: false,
      });
    }
    state.targetStarIndex = 0;
    state.dualTargets = state.level >= 2 ? [0, 3] : [0];
    state.triangulatedAngle = null;
    state.activeLane = "A";
    state.laneAComplete = false;
    state.laneBComplete = false;
    if (typeof btnSwitchLane !== "undefined") {
      btnSwitchLane.classList.toggle("hidden", state.level < 2);
      btnSwitchLane.textContent = "⇄ Lane A";
    }
  }

  function updateTriangulation() {
    const identified = state.stars.filter((s) => s.identified);
    if (identified.length < 2) {
      state.triangulatedAngle = null;
      return;
    }
    let sumX = 0;
    let sumY = 0;
    identified.forEach((s) => {
      sumX += Math.sin(s.angle);
      sumY += -Math.cos(s.angle);
    });
    state.triangulatedAngle = normalizeAngle(Math.atan2(sumX, -sumY));
  }

  function initRings() {
    const fracs = [0.74, 0.56, 0.38];
    const tutorialAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.5];
    state.rings = fracs.map((frac, idx) => ({
      frac,
      angle: normalizeAngle((idx * 1.3 + 0.5) % (Math.PI * 2)),
      targetAngle:
        state.level === 1
          ? tutorialAngles[idx]
          : normalizeAngle(Math.random() * Math.PI * 2),
      aligned: false,
    }));
    state.activeRing = 0;
    state.starsAligned = 0;
  }

  function resizeCanvas() {
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.width = window.innerWidth;
    state.height = window.innerHeight;

    canvas.width = Math.floor(state.width * state.dpr);
    canvas.height = Math.floor(state.height * state.dpr);

    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  }

  function onPointerMove(e) {
    state.mouseX = e.clientX;
    state.mouseY = e.clientY;
    state.hasMouse = true;
  }

  function onPointerDown(e) {
    if (e.target !== canvas) return;
    state.isDragging = true;
    state.mouseX = e.clientX;
    state.mouseY = e.clientY;
    state.hasMouse = true;

    if (state.isPlaying) {
      const now = state.time;
      if (now - state.lastActionTime < 0.35) {
        state.pressure = Math.min(100, state.pressure + 8);
      }
      state.lastActionTime = now;

      const cx = state.width * 0.5;
      const cy = state.height * 0.5;
      const astrolabeR = Math.min(state.width, state.height) * 0.14 * 0.86;
      const dist = Math.hypot(e.clientX - cx, e.clientY - cy);

      // Check if player clicked on a star to identify it
      const starOrbitR = Math.min(state.width, state.height) * 0.14 * 1.24;
      const targetStar = state.stars[state.targetStarIndex];
      state.stars.forEach((star, idx) => {
        const sx = cx + Math.sin(star.angle) * starOrbitR;
        const sy = cy - Math.cos(star.angle) * starOrbitR;
        if (Math.hypot(e.clientX - sx, e.clientY - sy) < 22) {
          if (state.level >= 2) {
            const expectedIdx = state.activeLane === "A" ? state.dualTargets[0] : state.dualTargets[1];
            if (state.activeLane === "B" && !state.laneAComplete) {
              state.pressure = Math.min(100, state.pressure + 10);
              showFeedback("Complete Lane A First!", false);
            } else if (idx === expectedIdx && !star.identified) {
              star.identified = true;
              if (state.activeLane === "A") state.laneAComplete = true;
              else state.laneBComplete = true;
              updateTriangulation();
              showFeedback(`Lane ${state.activeLane}: ${star.name} Locked!`, true);
            } else if (!star.identified) {
              state.pressure = Math.min(100, state.pressure + 12);
              showFeedback(`Wrong Star for Lane ${state.activeLane}`, false);
            }
          } else {
            const isValidTarget = state.dualTargets.includes(idx);
            if (isValidTarget && !star.identified) {
              star.identified = true;
              updateTriangulation();
              showFeedback(`${star.name} Locked!`, true);
              const nextIdx = state.dualTargets.find((i) => !state.stars[i].identified);
              if (nextIdx !== undefined) state.targetStarIndex = nextIdx;
            } else if (!star.identified) {
              state.pressure = Math.min(100, state.pressure + 12);
              showFeedback(`Wrong Star (${star.name})`, false);
            }
          }
        }
      });

      // Select closest ring if clicked inside astrolabe
      if (dist <= astrolabeR) {
        let bestIdx = 0;
        let bestDiff = Infinity;
        state.rings.forEach((ring, idx) => {
          const d = Math.abs(dist - astrolabeR * ring.frac);
          if (d < bestDiff) {
            bestDiff = d;
            bestIdx = idx;
          }
        });
        state.activeRing = bestIdx;
      }
    }
  }

  function onPointerUp() {
    state.isDragging = false;
  }

  function normalizeAngle(angle) {
    const twoPi = Math.PI * 2;
    return ((angle % twoPi) + twoPi) % twoPi;
  }

  function shortestAngleDiff(from, to) {
    return ((to - from + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  }

  function update(dt) {
    state.time += dt;

    const cx = state.width * 0.5;
    const cy = state.height * 0.5;
    const keySpeed = state.keys.shift ? 0.65 : 2.2;

    if (state.keys.left) {
      state.targetAngle = normalizeAngle(state.targetAngle - keySpeed * dt);
      if (state.isPlaying && state.rings[state.activeRing]) {
        const ring = state.rings[state.activeRing];
        if (!ring.aligned) {
          const prevDiff = Math.abs(shortestAngleDiff(ring.angle, ring.targetAngle));
          ring.angle = normalizeAngle(ring.angle - keySpeed * dt);
          const newDiff = Math.abs(shortestAngleDiff(ring.angle, ring.targetAngle));
          if (newDiff > prevDiff) {
            state.pressure = Math.min(100, state.pressure + (state.level >= 2 ? 28 : 18) * dt);
          }
        }
      }
    } else if (state.keys.right) {
      state.targetAngle = normalizeAngle(state.targetAngle + keySpeed * dt);
      if (state.isPlaying && state.rings[state.activeRing]) {
        const ring = state.rings[state.activeRing];
        if (!ring.aligned) {
          const prevDiff = Math.abs(shortestAngleDiff(ring.angle, ring.targetAngle));
          ring.angle = normalizeAngle(ring.angle + keySpeed * dt);
          const newDiff = Math.abs(shortestAngleDiff(ring.angle, ring.targetAngle));
          if (newDiff > prevDiff) {
            state.pressure = Math.min(100, state.pressure + (state.level >= 2 ? 28 : 18) * dt);
          }
        }
      }
    } else if (state.hasMouse && (state.isDragging || state.isPlaying)) {
      // Clockwise azimuth from North (0 rad = up)
      state.targetAngle = normalizeAngle(Math.atan2(state.mouseX - cx, -(state.mouseY - cy)));
      if (state.isPlaying && state.isDragging && state.rings[state.activeRing]) {
        const ring = state.rings[state.activeRing];
        if (!ring.aligned) ring.angle = state.targetAngle;
      }
    } else if (!state.isPlaying) {
      state.targetAngle = normalizeAngle(Math.sin(state.time * 0.9) * 0.08);
    }

    // Realistic angular physics: spring torque + rotational friction (damping)
    const diff = shortestAngleDiff(state.needleAngle, state.targetAngle);
    const springStiffness = 28;
    const friction = 6.5;
    state.needleVelocity += diff * springStiffness * dt;

    // Moving Atmospheric Declination Storm in Level 2+
    if (state.isPlaying && state.level >= 2) {
      state.storm.x += state.storm.vx * dt;
      state.storm.y = cy + Math.sin(state.time * 0.5) * 60;
      if (state.storm.x > state.width + 260) {
        state.storm.x = -260;
      }
      const distToAstrolabe = Math.hypot(state.storm.x - cx, state.storm.y - cy);
      state.storm.active = distToAstrolabe < state.storm.radius + Math.min(state.width, state.height) * 0.14;

      if (state.storm.active) {
        const stormGust = Math.sin(state.time * 2.4) * 1.15;
        state.needleVelocity += stormGust * dt;
      }
    } else {
      state.storm.active = false;
    }

    state.needleVelocity *= Math.exp(-friction * dt);
    state.needleAngle = normalizeAngle(state.needleAngle + state.needleVelocity * dt);

    // Alignment detection between needle and active ring's target star
    const activeRing = state.rings[state.activeRing];
    if (state.isPlaying && activeRing) {
      const needleDiff = Math.abs(shortestAngleDiff(state.needleAngle, activeRing.targetAngle));
      state.needleAligned = needleDiff < 0.07 && Math.abs(state.needleVelocity) < 0.4;
    } else {
      state.needleAligned = false;
    }

    if (state.isPlaying) {
      state.timerSeconds = Math.max(0, state.timerSeconds - dt);
      // Pressure dynamics: Level 2+ adds delayed-alignment & storm pressure
      if (state.level >= 2) {
        if (state.starsAligned < state.starsTotal) {
          state.pressure = Math.min(100, state.pressure + 2.2 * dt);
        } else {
          state.pressure = Math.max(10, state.pressure - 3.5 * dt);
        }
        if (state.storm.active) {
          state.pressure = Math.min(100, state.pressure + 4.5 * dt);
        }
      } else {
        state.pressure = Math.max(10, state.pressure - 4.5 * dt);
      }
      state.pressureNeedle += (state.pressure - state.pressureNeedle) * Math.min(1, dt * 8);

      const redlineLimit = state.level >= 2 ? 80 : 100;
      if (state.pressure >= redlineLimit || state.timerSeconds <= 0) {
        triggerGameOver(
          state.pressure >= redlineLimit ? "Redline Crossed!" : "Dawn Has Broken",
          state.pressure >= redlineLimit
            ? "The astrolabe crossed the critical pressure redline. Steady your hand and try again."
            : "The sun rose before the star bearings were charted. Set sail again!"
        );
        return;
      }

      // Compass rotation tick sound every 15 degrees
      if (Math.abs(shortestAngleDiff(state.needleAngle, state.lastTickAngle)) > 0.26) {
        state.lastTickAngle = state.needleAngle;
        playTone("tick");
      }

      // Warning sound when pressure enters redline
      if (state.pressure >= 75 && state.time - state.lastWarningTime > 1.2) {
        state.lastWarningTime = state.time;
        playTone("warning");
      }

      // Check ring alignments (wider ±8° tolerance in Level 1 tutorial, ±5° in higher levels)
      const tolerance = state.level === 1 ? 0.14 : 0.09;
      let alignedCount = 0;
      state.rings.forEach((ring) => {
        if (!ring.aligned && Math.abs(shortestAngleDiff(ring.angle, ring.targetAngle)) < tolerance) {
          ring.angle = ring.targetAngle;
          ring.aligned = true;
          showFeedback("Ring Aligned!", true);
        }
        if (ring.aligned) alignedCount++;
      });
      state.starsAligned = alignedCount;

      if (state.feedback.timer > 0) {
        state.feedback.timer = Math.max(0, state.feedback.timer - dt);
      }

      if (alignedCount === state.starsTotal && state.triangulatedAngle !== null) {
        triggerLevelComplete();
        return;
      }

      updateHud();
    }
  }

  function formatBearing(angleRad) {
    const deg = Math.round((normalizeAngle(angleRad) * 180) / Math.PI) % 360;
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    const dir = dirs[Math.round(deg / 45) % 8];
    return `${String(deg).padStart(3, "0")}° ${dir}`;
  }

  function updateHud() {
    const mins = Math.floor(state.timerSeconds / 60);
    const secs = Math.floor(state.timerSeconds % 60);
    hudLevel.textContent = state.level;
    hudTimer.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    hudTimer.classList.toggle("warning", state.timerSeconds <= 20);
    hudBearing.textContent = formatBearing(state.needleAngle);
    if (state.triangulatedAngle !== null) {
      hudTargetStar.textContent = `Course: ${formatBearing(state.triangulatedAngle)}`;
    } else if (state.level >= 2 && state.dualTargets.length === 2) {
      const s1 = state.stars[state.dualTargets[0]];
      const s2 = state.stars[state.dualTargets[1]];
      if (s1 && s2) {
        hudTargetStar.textContent = `${s1.name} (${s1.deg}°) & ${s2.name} (${s2.deg}°)`;
      }
    } else {
      const targetStar = state.stars[state.targetStarIndex];
      if (targetStar) {
        hudTargetStar.textContent = `${targetStar.name} · ${formatBearing(targetStar.angle)}`;
      }
    }
    hudPressureBar.style.width = `${Math.round(state.pressure)}%`;
    const pct = (state.starsAligned / state.starsTotal) * 100;
    hudProgressBar.style.width = `${pct}%`;
    hudProgressText.textContent = `${state.starsAligned} / ${state.starsTotal}`;
  }

  function lerpColor(a, b, t) {
    const ar = (a >> 16) & 255;
    const ag = (a >> 8) & 255;
    const ab = a & 255;
    const br = (b >> 16) & 255;
    const bg = (b >> 8) & 255;
    const bb = b & 255;
    const r = Math.round(ar + (br - ar) * t);
    const g = Math.round(ag + (bg - ag) * t);
    const bl = Math.round(ab + (bb - ab) * t);
    return `rgb(${r}, ${g}, ${bl})`;
  }

  function drawOceanBackground(w, h, t) {
    const dawnProgress = state.isPlaying
      ? Math.min(1, Math.max(0, 1 - state.timerSeconds / state.maxTimerSeconds))
      : 0;

    // Interpolate Night -> Twilight -> Sunrise (darker storm-night base in Level 2+)
    const isStormLevel = state.level >= 2;
    let topColor, midColor, botColor;
    if (dawnProgress < 0.5) {
      const p = dawnProgress * 2;
      topColor = lerpColor(isStormLevel ? 0x02040a : 0x040b18, 0x161b3a, p);
      midColor = lerpColor(isStormLevel ? 0x040c1a : 0x071830, 0x2c2b56, p);
      botColor = lerpColor(isStormLevel ? 0x010409 : 0x030a16, 0x101c34, p);
    } else {
      const p = (dawnProgress - 0.5) * 2;
      topColor = lerpColor(0x161b3a, 0x2d1b4e, p);
      midColor = lerpColor(0x2c2b56, 0xc2593f, p);
      botColor = lerpColor(0x101c34, 0xf59e0b, p);
    }

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, topColor);
    grad.addColorStop(0.55, midColor);
    grad.addColorStop(1, botColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Visual sunrise glow rising at the bottom horizon as deadline approaches
    if (dawnProgress > 0.55) {
      const sunAlpha = (dawnProgress - 0.55) / 0.45;
      const sunY = h * (1.05 - sunAlpha * 0.14);
      const sunGrad = ctx.createRadialGradient(w * 0.5, sunY, 10, w * 0.5, sunY, w * 0.45);
      sunGrad.addColorStop(0, `rgba(253, 224, 71, ${0.55 * sunAlpha})`);
      sunGrad.addColorStop(0.4, `rgba(249, 115, 22, ${0.3 * sunAlpha})`);
      sunGrad.addColorStop(1, "rgba(249, 115, 22, 0)");
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle animated ocean swells
    if (state.oceanMotion) {
      ctx.save();
      for (let i = 0; i < 6; i++) {
        const yBase = (h / 6) * i + 30;
        ctx.beginPath();
        ctx.strokeStyle = `rgba(56, 130, 196, ${0.05 + (i % 2) * 0.03})`;
        ctx.lineWidth = 1.5;
        for (let x = 0; x <= w; x += 24) {
          const y =
            yBase +
            Math.sin(x * 0.008 + t * 0.7 + i * 1.1) * 10 +
            Math.cos(x * 0.015 - t * 0.4 + i) * 5;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawCartographersDesk(w, h) {
    const padX = Math.max(24, w * 0.06);
    const padY = Math.max(24, h * 0.06);
    const deskX = padX;
    const deskY = padY;
    const deskW = w - padX * 2;
    const deskH = h - padY * 2;
    const radius = 14;

    // Desk drop shadow over ocean
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
    ctx.shadowBlur = 35;
    ctx.shadowOffsetY = 14;

    // Aged mahogany wood gradient
    const woodGrad = ctx.createLinearGradient(deskX, deskY, deskX + deskW, deskY + deskH);
    woodGrad.addColorStop(0, "#3b2314");
    woodGrad.addColorStop(0.5, "#4a2c18");
    woodGrad.addColorStop(1, "#2c190d");

    ctx.fillStyle = woodGrad;
    roundRect(ctx, deskX, deskY, deskW, deskH, radius);
    ctx.fill();
    ctx.restore();

    // Subtle wood grain planks
    ctx.save();
    roundRect(ctx, deskX, deskY, deskW, deskH, radius);
    ctx.clip();

    const plankCount = 8;
    const plankH = deskH / plankCount;
    for (let i = 1; i < plankCount; i++) {
      const py = deskY + i * plankH;
      ctx.strokeStyle = "rgba(18, 8, 3, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(deskX, py);
      ctx.lineTo(deskX + deskW, py);
      ctx.stroke();
    }

    // Warm lantern ambient glow from top-left
    if (state.lanternGlow) {
      const lanternFlicker = 0.92 + Math.sin(state.time * 5.2) * 0.04;
      const glow = ctx.createRadialGradient(
        deskX + deskW * 0.14,
        deskY + deskH * 0.16,
        10,
        deskX + deskW * 0.14,
        deskY + deskH * 0.16,
        Math.max(deskW, deskH) * 0.75
      );
      glow.addColorStop(0, `rgba(255, 196, 100, ${0.18 * lanternFlicker})`);
      glow.addColorStop(0.5, `rgba(255, 160, 60, ${0.06 * lanternFlicker})`);
      glow.addColorStop(1, "rgba(0, 0, 0, 0.25)");
      ctx.fillStyle = glow;
      ctx.fillRect(deskX, deskY, deskW, deskH);
    }
    ctx.restore();

    // Brass desk border trim
    ctx.strokeStyle = "rgba(196, 154, 69, 0.45)";
    ctx.lineWidth = 2;
    roundRect(ctx, deskX + 4, deskY + 4, deskW - 8, deskH - 8, radius - 3);
    ctx.stroke();

    return { deskX, deskY, deskW, deskH };
  }

  function drawSeaChart(desk) {
    const chartW = Math.min(desk.deskW * 0.76, 860);
    const chartH = Math.min(desk.deskH * 0.78, 560);
    const chartX = desk.deskX + (desk.deskW - chartW) * 0.48;
    const chartY = desk.deskY + (desk.deskH - chartH) * 0.5;

    // Parchment shadow
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 6;

    const parchmentGrad = ctx.createLinearGradient(chartX, chartY, chartX + chartW, chartY + chartH);
    parchmentGrad.addColorStop(0, "#e9d8b4");
    parchmentGrad.addColorStop(0.5, "#dfc89a");
    parchmentGrad.addColorStop(1, "#cdb17d");

    ctx.fillStyle = parchmentGrad;
    roundRect(ctx, chartX, chartY, chartW, chartH, 6);
    ctx.fill();
    ctx.restore();

    // Clip inside chart for grid, rhumb lines, coastlines, and compass rose
    ctx.save();
    roundRect(ctx, chartX, chartY, chartW, chartH, 6);
    ctx.clip();

    // Aged edge vignette
    const edgeGrad = ctx.createRadialGradient(
      chartX + chartW / 2,
      chartY + chartH / 2,
      Math.min(chartW, chartH) * 0.3,
      chartX + chartW / 2,
      chartY + chartH / 2,
      Math.max(chartW, chartH) * 0.75
    );
    edgeGrad.addColorStop(0, "rgba(255, 248, 230, 0.08)");
    edgeGrad.addColorStop(1, "rgba(95, 62, 24, 0.28)");
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(chartX, chartY, chartW, chartH);

    // Latitude / Longitude grid
    ctx.strokeStyle = "rgba(92, 64, 36, 0.18)";
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = chartX + step; x < chartX + chartW; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, chartY);
      ctx.lineTo(x, chartY + chartH);
      ctx.stroke();
    }
    for (let y = chartY + step; y < chartY + chartH; y += step) {
      ctx.beginPath();
      ctx.moveTo(chartX, y);
      ctx.lineTo(chartX + chartW, y);
      ctx.stroke();
    }

    // Rhumb lines radiating from chart rose
    const roseX = chartX + chartW * 0.24;
    const roseY = chartY + chartH * 0.34;
    ctx.strokeStyle = "rgba(110, 72, 34, 0.16)";
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      ctx.beginPath();
      ctx.moveTo(roseX, roseY);
      ctx.lineTo(roseX + Math.cos(a) * chartW, roseY + Math.sin(a) * chartW);
      ctx.stroke();
    }

    // Stylized hand-drawn islands / coastlines
    drawIsland(chartX + chartW * 0.16, chartY + chartH * 0.72, 54, 0.4);
    drawIsland(chartX + chartW * 0.78, chartY + chartH * 0.26, 68, -0.3);
    drawIsland(chartX + chartW * 0.72, chartY + chartH * 0.76, 42, 1.1);

    // Split sea chart lanes in Level 2+
    if (state.level >= 2) {
      ctx.save();
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);

      // Lane A (Upper)
      ctx.strokeStyle = state.laneAComplete
        ? "rgba(110, 231, 183, 0.75)"
        : state.activeLane === "A"
        ? "rgba(246, 227, 168, 0.85)"
        : "rgba(138, 43, 43, 0.45)";
      ctx.beginPath();
      ctx.moveTo(chartX + 24, chartY + chartH * 0.28);
      ctx.quadraticCurveTo(
        chartX + chartW * 0.5,
        chartY + chartH * 0.18,
        chartX + chartW - 24,
        chartY + chartH * 0.34
      );
      ctx.stroke();

      // Lane B (Lower)
      ctx.strokeStyle = state.laneBComplete
        ? "rgba(110, 231, 183, 0.75)"
        : state.activeLane === "B"
        ? "rgba(246, 227, 168, 0.85)"
        : "rgba(138, 43, 43, 0.45)";
      ctx.beginPath();
      ctx.moveTo(chartX + 24, chartY + chartH * 0.72);
      ctx.quadraticCurveTo(
        chartX + chartW * 0.5,
        chartY + chartH * 0.82,
        chartX + chartW - 24,
        chartY + chartH * 0.66
      );
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(84, 52, 24, 0.85)";
      ctx.font = "700 11px system-ui, sans-serif";
      ctx.fillText("LANE A", chartX + 30, chartY + chartH * 0.24);
      ctx.fillText("LANE B", chartX + 30, chartY + chartH * 0.77);
      ctx.restore();
    }

    // Chart border frame
    ctx.strokeStyle = "rgba(84, 52, 24, 0.55)";
    ctx.lineWidth = 2;
    ctx.strokeRect(chartX + 10, chartY + 10, chartW - 20, chartH - 20);

    // Small ornate compass rose on the chart
    drawChartCompassRose(roseX, roseY, 28);

    ctx.restore();

    // Rolled parchment scroll edge on the right
    const scrollW = 16;
    const scrollGrad = ctx.createLinearGradient(
      chartX + chartW - scrollW,
      0,
      chartX + chartW,
      0
    );
    scrollGrad.addColorStop(0, "#b8965d");
    scrollGrad.addColorStop(0.5, "#ead7ae");
    scrollGrad.addColorStop(1, "#8c6d3b");
    ctx.fillStyle = scrollGrad;
    roundRect(ctx, chartX + chartW - scrollW * 0.5, chartY - 4, scrollW, chartH + 8, 8);
    ctx.fill();

    return { chartX, chartY, chartW, chartH };
  }

  function drawIsland(cx, cy, r, rot) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.beginPath();
    const points = 14;
    for (let i = 0; i <= points; i++) {
      const a = (i / points) * Math.PI * 2;
      const wobble = 0.75 + Math.sin(i * 2.7) * 0.22 + Math.cos(i * 4.1) * 0.12;
      const px = Math.cos(a) * r * wobble;
      const py = Math.sin(a) * r * 0.68 * wobble;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(164, 130, 82, 0.32)";
    ctx.fill();
    ctx.strokeStyle = "rgba(86, 56, 28, 0.6)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  function drawChartCompassRose(cx, cy, r) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = "rgba(88, 52, 22, 0.65)";
    ctx.fillStyle = "rgba(88, 52, 22, 0.55)";
    ctx.lineWidth = 1;

    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.18, -r * 0.18);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(-r * 0.18, -r * 0.18);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawCompassAstrolabe(cx, cy, radius) {
    ctx.save();
    ctx.translate(cx, cy);

    // Drop shadow
    ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;

    // Top suspension ring (throne)
    ctx.strokeStyle = "#d4af37";
    ctx.lineWidth = Math.max(3, radius * 0.04);
    ctx.beginPath();
    ctx.arc(0, -radius * 1.08, radius * 0.1, 0, Math.PI * 2);
    ctx.stroke();

    // Outer brass bezel (mater)
    const brassGrad = ctx.createLinearGradient(-radius, -radius, radius, radius);
    brassGrad.addColorStop(0, "#f2d27c");
    brassGrad.addColorStop(0.5, "#b8892d");
    brassGrad.addColorStop(1, "#704d10");

    ctx.fillStyle = brassGrad;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = "transparent";

    // Inner dark celestial dial face
    const faceRadius = radius * 0.86;
    const faceGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, faceRadius);
    faceGrad.addColorStop(0, "#102a4c");
    faceGrad.addColorStop(0.7, "#091930");
    faceGrad.addColorStop(1, "#050e1c");
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.arc(0, 0, faceRadius, 0, Math.PI * 2);
    ctx.fill();

    // Circular altitude rings (almucantars) with interactive alignment notches & target stars
    state.rings.forEach((ring, idx) => {
      const r = faceRadius * ring.frac;
      const isActive = state.isPlaying && idx === state.activeRing;

      // Ring circle
      ctx.save();
      ctx.strokeStyle = ring.aligned
        ? "#6ee7b7"
        : isActive
        ? "#f6e3a8"
        : "rgba(231, 198, 108, 0.35)";
      ctx.lineWidth = isActive ? 2.5 : 1.5;
      if (!isActive && !ring.aligned) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Target star marker on the ring
      const tx = Math.sin(ring.targetAngle) * r;
      const ty = -Math.cos(ring.targetAngle) * r;
      ctx.save();
      ctx.fillStyle = ring.aligned ? "#6ee7b7" : "#7dd3fc";
      ctx.shadowColor = ring.aligned ? "#6ee7b7" : "#38bdf8";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(tx, ty, isActive ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Player-rotatable brass notch on the ring
      const nx = Math.sin(ring.angle) * r;
      const ny = -Math.cos(ring.angle) * r;
      ctx.save();
      ctx.fillStyle = ring.aligned ? "#6ee7b7" : isActive ? "#f59e0b" : "#d4af37";
      ctx.strokeStyle = "#0b1021";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(nx, ny, isActive ? 6.5 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Meridian & horizon crosshairs
    ctx.strokeStyle = "rgba(231, 198, 108, 0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -faceRadius);
    ctx.lineTo(0, faceRadius);
    ctx.moveTo(-faceRadius, 0);
    ctx.lineTo(faceRadius, 0);
    ctx.stroke();

    // 360-degree markings (every 5°)
    for (let deg = 0; deg < 360; deg += 5) {
      const a = ((deg - 90) * Math.PI) / 180;
      const isMajor = deg % 30 === 0;
      const isMid = deg % 15 === 0;
      const r1 = radius * (isMajor ? 0.87 : isMid ? 0.9 : 0.93);
      const r2 = radius * 0.97;

      ctx.strokeStyle = isMajor ? "#1c1204" : "rgba(28, 18, 4, 0.65)";
      ctx.lineWidth = isMajor ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      ctx.stroke();

      // Degree labels every 30°
      if (isMajor) {
        const labelR = faceRadius * 0.88;
        ctx.fillStyle = "rgba(244, 220, 160, 0.82)";
        ctx.font = `600 ${Math.max(8, Math.round(radius * 0.085))}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${deg}°`, Math.cos(a) * labelR, Math.sin(a) * labelR);
      }
    }

    // Cardinal letters
    ctx.fillStyle = "#f6e3a8";
    ctx.font = `700 ${Math.max(11, Math.round(radius * 0.13))}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const cardR = faceRadius * 0.66;
    ctx.fillText("N", 0, -cardR);
    ctx.fillText("S", 0, cardR);
    ctx.fillText("E", cardR, 0);
    ctx.fillText("W", -cardR, 0);

    // Central Azimuth Needle (Alidade)
    ctx.save();
    ctx.rotate(state.needleAngle);

    // Needle shadow (glows emerald-gold when aligned with active target)
    ctx.shadowColor = state.needleAligned ? "#6ee7b7" : "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = state.needleAligned ? 16 : 8;

    // North / Azimuth tip (crimson, or emerald when aligned)
    ctx.fillStyle = state.needleAligned ? "#34d399" : "#d94b3d";
    ctx.strokeStyle = "#f2d27c";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -faceRadius * 0.82);
    ctx.lineTo(radius * 0.07, 0);
    ctx.lineTo(-radius * 0.07, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // South counter-pointer (ivory/silver)
    ctx.fillStyle = "#cfd8e3";
    ctx.beginPath();
    ctx.moveTo(0, faceRadius * 0.72);
    ctx.lineTo(radius * 0.06, 0);
    ctx.lineTo(-radius * 0.06, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    // Center brass boss / pin
    ctx.fillStyle = "#f2d27a";
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#5c3d0c";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Celestial stars around the outer perimeter
    if (state.isPlaying) {
      const starOrbitR = radius * 1.24;
      state.stars.forEach((star, idx) => {
        const sx = Math.sin(star.angle) * starOrbitR;
        const sy = -Math.cos(star.angle) * starOrbitR;
        const isTarget = state.dualTargets.includes(idx) && !star.identified;
        const twinkle = 0.8 + Math.sin(state.time * 3 + idx) * 0.2;

        ctx.save();
        ctx.fillStyle = star.identified
          ? "#6ee7b7"
          : isTarget
          ? "#fef08a"
          : "rgba(226, 232, 240, 0.85)";
        ctx.shadowColor = isTarget ? "#fde047" : "#93c5fd";
        ctx.shadowBlur = (isTarget ? 14 : 6) * twinkle;
        ctx.beginPath();
        ctx.arc(sx, sy, isTarget ? 6 : 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowColor = "transparent";
        ctx.fillStyle = isTarget ? "#fef08a" : "rgba(203, 213, 225, 0.75)";
        ctx.font = `${isTarget ? "700" : "500"} 11px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(`${star.name} (${star.deg}°)`, sx, sy + 16);
        ctx.restore();

        // Sight-line for identified stars
        if (star.identified) {
          ctx.save();
          ctx.strokeStyle = "rgba(110, 231, 183, 0.45)";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(sx, sy);
          ctx.stroke();
          ctx.restore();
        }
      });

      // Triangulated navigation heading vector (when 2+ stars are aligned)
      if (state.triangulatedAngle !== null) {
        const vx = Math.sin(state.triangulatedAngle) * (radius * 1.45);
        const vy = -Math.cos(state.triangulatedAngle) * (radius * 1.45);
        ctx.save();
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 2.5;
        ctx.shadowColor = "#34d399";
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(vx, vy);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function drawNavigationEquipment(desk, chart) {
    // 1. Brass Dividers (Calipers) on bottom-left of chart
    ctx.save();
    ctx.translate(chart.chartX + chart.chartW * 0.18, chart.chartY + chart.chartH * 0.78);
    ctx.rotate(-0.45);
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 8;
    ctx.strokeStyle = "#c89b3c";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-18, 64);
    ctx.moveTo(0, 0);
    ctx.lineTo(18, 64);
    ctx.stroke();
    ctx.fillStyle = "#e6c367";
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Brass & Leather Spyglass on right side of desk
    const spyX = desk.deskX + desk.deskW * 0.87;
    const spyY = desk.deskY + desk.deskH * 0.68;
    ctx.save();
    ctx.translate(spyX, spyY);
    ctx.rotate(0.28);
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 12;

    // Leather barrel
    ctx.fillStyle = "#4d2714";
    roundRect(ctx, -12, -55, 24, 90, 4);
    ctx.fill();

    // Brass rings & eyepiece
    ctx.fillStyle = "#cfa042";
    roundRect(ctx, -14, -60, 28, 12, 3);
    ctx.fill();
    roundRect(ctx, -10, 35, 20, 24, 3);
    ctx.fill();
    ctx.restore();
  }

  function roundRect(context, x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawPressureGauge(cx, cy, radius) {
    ctx.save();
    ctx.translate(cx, cy);

    const isCritical = state.pressure >= 80;
    const pulse = isCritical ? 0.6 + Math.sin(state.time * 10) * 0.4 : 0;

    // Brass bezel
    ctx.shadowColor = isCritical ? `rgba(239, 68, 68, ${pulse})` : "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = isCritical ? 22 : 14;
    ctx.fillStyle = "#b8892d";
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = "transparent";

    // Dial face
    ctx.fillStyle = "#f4e8c1";
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.85, 0, Math.PI * 2);
    ctx.fill();

    // Critical Redline arc (80% - 100%)
    const startAngle = Math.PI * 0.75;
    const endAngle = Math.PI * 2.25;
    const redStart = startAngle + (endAngle - startAngle) * 0.8;

    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = Math.max(4, radius * 0.1);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.72, redStart, endAngle);
    ctx.stroke();

    // Gauge ticks
    for (let i = 0; i <= 10; i++) {
      const a = startAngle + ((endAngle - startAngle) * i) / 10;
      const r1 = radius * 0.62;
      const r2 = radius * 0.78;
      ctx.strokeStyle = i >= 8 ? "#dc2626" : "#3b2314";
      ctx.lineWidth = i % 2 === 0 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      ctx.stroke();
    }

    // Moving pressure needle
    const needleA = startAngle + ((endAngle - startAngle) * state.pressureNeedle) / 100;
    ctx.save();
    ctx.rotate(needleA);
    ctx.strokeStyle = isCritical ? "#dc2626" : "#1e293b";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-radius * 0.12, 0);
    ctx.lineTo(radius * 0.7, 0);
    ctx.stroke();
    ctx.restore();

    // Center cap
    ctx.fillStyle = "#3b2314";
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.1, 0, Math.PI * 2);
    ctx.fill();

    // Label
    ctx.fillStyle = isCritical ? "#dc2626" : "#3b2314";
    ctx.font = `700 ${Math.max(8, Math.round(radius * 0.16))}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(isCritical ? "CRITICAL" : "PRESSURE", 0, radius * 0.45);

    ctx.restore();
  }

  function render() {
    const { width, height, time } = state;

    drawOceanBackground(width, height, time);
    const desk = drawCartographersDesk(width, height);
    const chart = drawSeaChart(desk);
    drawNavigationEquipment(desk, chart);

    const compassRadius = Math.min(width, height) * 0.14;
    drawCompassAstrolabe(width * 0.5, height * 0.5, compassRadius);

    const gaugeRadius = Math.min(width, height) * 0.065;
    drawPressureGauge(desk.deskX + desk.deskW * 0.14, height * 0.5, gaugeRadius);

    // Moving Declination Storm Animation & Warning Indicator (Level 2+)
    if (state.isPlaying && state.level >= 2) {
      const s = state.storm;
      ctx.save();
      const cloudGrad = ctx.createRadialGradient(s.x, s.y, 10, s.x, s.y, s.radius);
      cloudGrad.addColorStop(0, "rgba(15, 23, 42, 0.55)");
      cloudGrad.addColorStop(0.6, "rgba(30, 41, 59, 0.3)");
      cloudGrad.addColorStop(1, "rgba(15, 23, 42, 0)");
      ctx.fillStyle = cloudGrad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();

      // Subtle storm wind/rain streaks
      ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 6; i++) {
        const rx = s.x - s.radius * 0.5 + ((i * 43 + time * 120) % s.radius);
        const ry = s.y - s.radius * 0.4 + ((i * 29 + time * 160) % (s.radius * 0.8));
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 10, ry + 14);
        ctx.stroke();
      }
      ctx.restore();

      if (s.active) {
        ctx.save();
        ctx.fillStyle = "rgba(234, 179, 8, 0.9)";
        ctx.font = "700 13px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("⚡ DECLINATION STORM — COMPENSATE AIM", width * 0.5, 82);
        ctx.restore();
      }
    }

    // Visual alignment / error feedback badge
    if (state.feedback.timer > 0 && state.feedback.text) {
      const alpha = Math.min(1, state.feedback.timer / 0.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = state.feedback.color;
      ctx.font = "700 16px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.shadowColor = "rgba(0, 0, 0, 0.7)";
      ctx.shadowBlur = 8;
      ctx.fillText(state.feedback.text, width * 0.5, height * 0.5 - compassRadius * 1.48);
      ctx.restore();
    }

    // Render particles
    state.particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Level 1 Beginner Step-by-Step Tutorial Guide
    if (state.isPlaying && state.level === 1) {
      const identifiedCount = state.stars.filter((s) => s.identified).length;
      let tip =
        "Step 1/4 — Rotate Needle: Drag with your mouse or press A/D (←/→) to aim the azimuth needle.";

      if (state.pressure >= 65) {
        tip =
          "Step 4/4 — Manage Pressure: Rotate steadily! Rapid actions or turning away raises pressure toward the redline.";
      } else if (state.starsAligned >= 1 && identifiedCount === 0) {
        tip =
          "Step 3/4 — Identify Stars: Click the highlighted yellow star matching the Target Star in the HUD.";
      } else if (state.hasMouse || state.keys.left || state.keys.right) {
        if (state.starsAligned === 0) {
          tip =
            "Step 2/4 — Align Rings: Line up the gold notch with the glowing cyan star (use W/S or 1–3 to switch rings).";
        } else {
          tip =
            "Step 4/4 — Manage Pressure: Keep movements steady so the pressure gauge stays below the critical redline.";
        }
      }

      ctx.save();
      ctx.fillStyle = "rgba(8, 18, 36, 0.84)";
      roundRect(ctx, width * 0.5 - 300, 78, 600, 32, 8);
      ctx.fill();
      ctx.strokeStyle = "rgba(212, 175, 55, 0.4)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "#f4e8c1";
      ctx.font = "500 12.5px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tip, width * 0.5, 94);
      ctx.restore();
    }

    // Critical pressure redline warning vignette
    if (state.isPlaying && state.pressure >= 80) {
      const intensity = ((state.pressure - 80) / 20) * (0.25 + Math.sin(time * 9) * 0.1);
      const warnGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.28,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72
      );
      warnGrad.addColorStop(0, "rgba(220, 38, 38, 0)");
      warnGrad.addColorStop(1, `rgba(220, 38, 38, ${Math.max(0.08, intensity)})`);
      ctx.fillStyle = warnGrad;
      ctx.fillRect(0, 0, width, height);
    }
  }

  function gameLoop(timestamp) {
    if (!state.lastTime) state.lastTime = timestamp;
    const dt = Math.min((timestamp - state.lastTime) / 1000, 0.1);
    state.lastTime = timestamp;

    update(dt);
    render();

    requestAnimationFrame(gameLoop);
  }

  // Menu & Modal Wiring
  const mainMenu = document.getElementById("mainMenu");
  const storyIntroModal = document.getElementById("storyIntroModal");
  const instructionsModal = document.getElementById("instructionsModal");
  const settingsModal = document.getElementById("settingsModal");
  const exitModal = document.getElementById("exitModal");
  const gameOverModal = document.getElementById("gameOverModal");
  const gameOverTitle = document.getElementById("gameOverTitle");
  const gameOverText = document.getElementById("gameOverText");
  const levelCompleteModal = document.getElementById("levelCompleteModal");
  const levelCompleteTitle = document.getElementById("levelCompleteTitle");
  const statScore = document.getElementById("statScore");
  const statTime = document.getElementById("statTime");
  const statPressure = document.getElementById("statPressure");
  const btnNextLevel = document.getElementById("btnNextLevel");

  function triggerLevelComplete() {
    state.isPlaying = false;
    playTone("success");
    gameHud.classList.add("hidden");
    controlBar.classList.add("hidden");

    const score = Math.round(
      state.timerSeconds * 10 + (100 - state.pressure) * 5 + state.level * 100
    );
    const mins = Math.floor(state.timerSeconds / 60);
    const secs = Math.floor(state.timerSeconds % 60);
    const pressurePerf =
      state.pressure < 50 ? "Steady" : state.pressure < 80 ? "Good" : "Close Call";

    levelCompleteTitle.textContent = `Level ${state.level} Complete!`;
    statScore.textContent = score;
    statTime.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    statPressure.textContent = pressurePerf;
    btnNextLevel.textContent = `Continue to Level ${state.level + 1}`;
    levelCompleteModal.classList.remove("hidden");
  }

  btnNextLevel.addEventListener("click", () => {
    levelCompleteModal.classList.add("hidden");
    state.level += 1;
    state.maxTimerSeconds = state.level === 2 ? 90 : Math.max(60, 120 - (state.level - 2) * 15);
    state.timerSeconds = state.maxTimerSeconds;
    state.pressure = 25;
    state.pressureNeedle = 25;
    initRings();
    initStars();
    state.isPlaying = true;
    gameHud.classList.remove("hidden");
    controlBar.classList.remove("hidden");
    updateHud();
  });

  function triggerGameOver(title, message) {
    state.isPlaying = false;
    gameHud.classList.add("hidden");
    controlBar.classList.add("hidden");
    gameOverTitle.textContent = title;
    gameOverText.textContent = message;
    gameOverModal.classList.remove("hidden");
  }

  document.getElementById("btnRetry").addEventListener("click", () => {
    gameOverModal.classList.add("hidden");
    state.pressure = 25;
    state.pressureNeedle = 25;
    state.maxTimerSeconds = 180;
    state.timerSeconds = 180;
    state.level = 1;
    initRings();
    initStars();
    state.isPlaying = true;
    gameHud.classList.remove("hidden");
    controlBar.classList.remove("hidden");
    updateHud();
  });

  // Interactive Control Bar Buttons
  const btnRotateLeft = document.getElementById("btnRotateLeft");
  const btnRotateRight = document.getElementById("btnRotateRight");

  btnRotateLeft.addEventListener("pointerdown", () => (state.keys.left = true));
  btnRotateLeft.addEventListener("pointerup", () => (state.keys.left = false));
  btnRotateLeft.addEventListener("pointerleave", () => (state.keys.left = false));

  btnRotateRight.addEventListener("pointerdown", () => (state.keys.right = true));
  btnRotateRight.addEventListener("pointerup", () => (state.keys.right = false));
  btnRotateRight.addEventListener("pointerleave", () => (state.keys.right = false));

  const btnNextRing = document.getElementById("btnNextRing");
  const btnSwitchLane = document.getElementById("btnSwitchLane");

  btnSwitchLane.addEventListener("click", () => {
    state.activeLane = state.activeLane === "A" ? "B" : "A";
    btnSwitchLane.textContent = `⇄ Lane ${state.activeLane}`;
  });
  btnNextRing.addEventListener("click", () => {
    if (state.rings.length) {
      state.activeRing = (state.activeRing + 1) % state.rings.length;
    }
  });
  const gameHud = document.getElementById("gameHud");
  const controlBar = document.getElementById("controlBar");
  const hudLevel = document.getElementById("hudLevel");
  const hudTimer = document.getElementById("hudTimer");
  const hudBearing = document.getElementById("hudBearing");
  const hudTargetStar = document.getElementById("hudTargetStar");
  const hudPressureBar = document.getElementById("hudPressureBar");
  const hudProgressBar = document.getElementById("hudProgressBar");
  const hudProgressText = document.getElementById("hudProgressText");

  function pauseGame() {
    state.isPlaying = false;
    gameHud.classList.add("hidden");
    controlBar.classList.add("hidden");
    mainMenu.classList.remove("hidden");
  }

  document.getElementById("btnPlay").addEventListener("click", () => {
    mainMenu.classList.add("hidden");
    storyIntroModal.classList.remove("hidden");
  });

  document.getElementById("btnBeginVoyage").addEventListener("click", () => {
    storyIntroModal.classList.add("hidden");
    startOceanAudio();
    state.isPlaying = true;
    gameHud.classList.remove("hidden");
    controlBar.classList.remove("hidden");
    updateHud();
  });

  document.getElementById("btnPause").addEventListener("click", pauseGame);

  document.getElementById("btnInstructions").addEventListener("click", () => {
    mainMenu.classList.add("hidden");
    instructionsModal.classList.remove("hidden");
  });

  document.getElementById("btnCloseInstructions").addEventListener("click", () => {
    instructionsModal.classList.add("hidden");
    mainMenu.classList.remove("hidden");
  });

  document.getElementById("btnSettings").addEventListener("click", () => {
    mainMenu.classList.add("hidden");
    settingsModal.classList.remove("hidden");
  });

  document.getElementById("btnCloseSettings").addEventListener("click", () => {
    settingsModal.classList.add("hidden");
    mainMenu.classList.remove("hidden");
  });

  document.getElementById("btnExit").addEventListener("click", () => {
    mainMenu.classList.add("hidden");
    exitModal.classList.remove("hidden");
  });

  document.getElementById("btnReturnMenu").addEventListener("click", () => {
    exitModal.classList.add("hidden");
    mainMenu.classList.remove("hidden");
  });

  document.getElementById("optOceanMotion").addEventListener("change", (e) => {
    state.oceanMotion = e.target.checked;
  });

  document.getElementById("optLanternGlow").addEventListener("change", (e) => {
    state.lanternGlow = e.target.checked;
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.isPlaying) {
      pauseGame();
    }
    if (e.key === "1") state.activeRing = 0;
    if (e.key === "2") state.activeRing = 1;
    if (e.key === "3") state.activeRing = 2;
    if ((e.key === "Tab" || e.key === "ArrowUp" || e.key === "w" || e.key === "W") && state.isPlaying) {
      e.preventDefault();
      state.activeRing = (state.activeRing + 1) % state.rings.length;
    }
    if ((e.key === "ArrowDown" || e.key === "s" || e.key === "S") && state.isPlaying) {
      e.preventDefault();
      state.activeRing = (state.activeRing - 1 + state.rings.length) % state.rings.length;
    }
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") state.keys.left = true;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") state.keys.right = true;
    if (e.key === "Shift") state.keys.shift = true;
  });

  window.addEventListener("keyup", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") state.keys.left = false;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") state.keys.right = false;
    if (e.key === "Shift") state.keys.shift = false;
  });

  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointerup", onPointerUp);
  initRings();
  initStars();
  resizeCanvas();
  requestAnimationFrame(gameLoop);
})();
