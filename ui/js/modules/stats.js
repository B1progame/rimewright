(function () {
  const B = Boreal, h = B.h;
  const charts = {};

  function chart(label, key, unit, color, max) {
    const cv = h('canvas', { class: 'chart', width: 640, height: 150 });
    const val = h('b', { style: 'font-size:20px' }, '-');
    const card = h('div', { class: 'card' }, h('div', { class: 'row', style: 'margin-bottom:6px' }, h('span', { class: 'muted small', style: 'text-transform:uppercase;letter-spacing:.9px;font-weight:650' }, label), h('span', { style: 'text-align:right' }, val)), cv);
    charts[key] = { cv, val, unit, color, max };
    return card;
  }

  function draw(key) {
    const c = charts[key], data = B.hist[key], g = c.cv.getContext('2d'), W = c.cv.width, H = c.cv.height;
    g.clearRect(0, 0, W, H);
    const mx = c.max || Math.max(10, ...data) * 1.2;
    g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, (H / 4) * i); g.lineTo(W, (H / 4) * i); g.stroke(); }
    if (data.length < 2) return;
    const step = W / 119, x = (i) => W - (data.length - 1 - i) * step, y = (v) => H - 6 - (Math.min(v, mx) / mx) * (H - 14);
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, c.color + '66'); grad.addColorStop(1, c.color + '00');
    g.beginPath(); g.moveTo(x(0), H); data.forEach((v, i) => g.lineTo(x(i), y(v))); g.lineTo(x(data.length - 1), H); g.closePath(); g.fillStyle = grad; g.fill();
    g.beginPath(); data.forEach((v, i) => (i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)))); g.strokeStyle = c.color; g.lineWidth = 2.2; g.lineJoin = 'round'; g.stroke();
    c.val.textContent = B.fmt.n1(data[data.length - 1]) + ' ' + c.unit;
  }

  B.register({
    id: 'stats', title: 'Stats', order: 4,
    icon: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    mount(root) {
      const up = h('b', {}, '-'), sysBar = h('i'), sysTxt = h('div', { class: 'muted small', style: 'margin-top:6px' }, '');
      root.append(B.pageHeader(B.icons['Stats'] || B.icons['Home'], 'Stats', 'Live performance of the running server.'),
        h('div', { class: 'grid g2' }, chart('Server CPU', 'cpu', '%', '#5eead4', 100), chart('Server memory', 'mem', 'MB', '#7c9cff'),
          chart('Tick rate', 'tps', 'TPS', '#c084fc'), chart('Time per tick', 'mspt', 'ms', '#fbbf24')),
        h('div', { class: 'grid g2', style: 'margin-top:14px' },
          h('div', { class: 'card' }, h('div', { class: 'muted small' }, 'UPTIME'), h('div', { class: 'big', id: 'stUp' }, '-')),
          h('div', { class: 'card' }, h('div', { class: 'muted small' }, 'SYSTEM MEMORY'), h('div', { class: 'bar', style: 'margin-top:12px' }, sysBar), sysTxt)));
      B.on('stats', (s) => {
        document.getElementById('stUp').textContent = s.phase === 'running' ? B.fmt.up(s.uptime) : '-';
        sysBar.style.width = (s.sys_mem_used_mb / s.sys_mem_total_mb) * 100 + '%';
        sysTxt.textContent = `${(s.sys_mem_used_mb / 1024).toFixed(1)} of ${(s.sys_mem_total_mb / 1024).toFixed(1)} GB used  -  system CPU ${B.fmt.n1(s.sys_cpu)}%`;
        if (document.querySelector('#page-stats.on')) Object.keys(charts).forEach(draw);
      });
    },
    show() { Object.keys(charts).forEach(draw); },
  });
})();
