// Same liquid wave as the Home "Daily Dose" card (copied from app/(tabs)/home.tsx).
export const LIQUID_CANVAS_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    html, body { width:100%; height:100%; overflow:hidden; background:transparent; }
    canvas { display:block; width:100%; height:100%; filter: blur(10px) saturate(190%); opacity: 0.90; }
  </style>
</head>
<body>
  <canvas id="c"></canvas>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    let w = 0, h = 0, t = 0;
    function resize() {
      w = canvas.width = window.innerWidth || 360;
      h = canvas.height = window.innerHeight || 80;
    }
    window.addEventListener('resize', resize);
    resize();
    function draw() {
      ctx.clearRect(0,0,w,h);
      t += 0.016;

      // Wave 1: MindGains Teal -> Emerald -> Sky Cyan -> Indigo
      const g1 = ctx.createLinearGradient(0, 0, w, 0);
      g1.addColorStop(0, 'rgba(15, 118, 110, 0.88)');    /* Deep Teal */
      g1.addColorStop(0.35, 'rgba(123, 227, 176, 0.85)'); /* Emerald */
      g1.addColorStop(0.70, 'rgba(56, 189, 248, 0.80)');  /* Sky Cyan */
      g1.addColorStop(1, 'rgba(99, 102, 241, 0.78)');    /* Indigo */

      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let x = 0; x <= w; x += 4) {
        const y = Math.sin(x * 0.008 + t) * 18 + Math.cos(x * 0.015 - t * 0.85) * 12 + 32;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, 0);
      ctx.closePath();
      ctx.fillStyle = g1;
      ctx.fill();

      // Wave 2: Counter-flowing Indigo -> Sky Cyan -> Emerald -> Teal
      const g2 = ctx.createLinearGradient(w, 0, 0, 0);
      g2.addColorStop(0, 'rgba(99, 102, 241, 0.75)');
      g2.addColorStop(0.35, 'rgba(56, 189, 248, 0.78)');
      g2.addColorStop(0.70, 'rgba(123, 227, 176, 0.82)');
      g2.addColorStop(1, 'rgba(15, 118, 110, 0.85)');

      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let x = 0; x <= w; x += 4) {
        const y = Math.cos(x * 0.010 - t * 0.95) * 16 + Math.sin(x * 0.018 + t * 0.75) * 10 + 26;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, 0);
      ctx.closePath();
      ctx.fillStyle = g2;
      ctx.fill();

      requestAnimationFrame(draw);
    }
    draw();
  </script>
</body>
</html>`;
