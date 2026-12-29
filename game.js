(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const state = {
    width: 0,
    height: 0,
    dpr: 1,
    angle: 0,
    lastTime: 0,
  };

  function resizeCanvas() {
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.width = window.innerWidth;
    state.height = window.innerHeight;

    canvas.width = Math.floor(state.width * state.dpr);
    canvas.height = Math.floor(state.height * state.dpr);

    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  }

  function update(dt) {
    state.angle += dt * 0.4;
  }

  function render() {
    const { width, height, angle } = state;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(width, height) * 0.22;

    // Background
    ctx.fillStyle = "#0b1021";
    ctx.fillRect(0, 0, width, height);

    // Outer astrolabe ring
    ctx.save();
    ctx.translate(cx, cy);

    ctx.strokeStyle = "#d4af37";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Inner rotating ring
    ctx.rotate(angle);
    ctx.strokeStyle = "rgba(212, 175, 55, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    // Compass needle
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.85);
    ctx.lineTo(0, radius * 0.85);
    ctx.moveTo(-radius * 0.85, 0);
    ctx.lineTo(radius * 0.85, 0);
    ctx.stroke();

    ctx.restore();

    // Title
    ctx.fillStyle = "#f4e8c1";
    ctx.font = "600 20px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("COMPASS ASTROLABE", cx, cy + radius + 42);
  }

  function gameLoop(timestamp) {
    if (!state.lastTime) state.lastTime = timestamp;
    const dt = Math.min((timestamp - state.lastTime) / 1000, 0.1);
    state.lastTime = timestamp;

    update(dt);
    render();

    requestAnimationFrame(gameLoop);
  }

  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();
  requestAnimationFrame(gameLoop);
})();
