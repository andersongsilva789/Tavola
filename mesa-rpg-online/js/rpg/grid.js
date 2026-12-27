window.RPG = window.RPG || {};

// Geometria do tabuleiro (quadrado ou hexagonal). Só contas: quem desenha é o vtt.js.
// Nos dois tipos, o centro de um espaço fica a 60px (1,5m) do centro do espaço vizinho.
window.RPG.grid = (function () {
  const TAM = 60;
  const LADO = TAM / Math.sqrt(3); // lado do hexágono (ponta para cima, 60px de largura)
  const METROS = 1.5;

  const normalizar = (tipo) => (tipo === 'hexagonal' ? 'hexagonal' : 'quadrado');
  const ehHex = (tipo) => tipo === 'hexagonal';

  const centroHex = (q, r) => ({ x: TAM * (q + r / 2) + TAM / 2, y: LADO * 1.5 * r + LADO });

  // Deslocamento em pixels -> coordenadas axiais (q, r)
  const paraAxial = (dx, dy) => {
    const r = dy / (LADO * 1.5);
    return { q: dx / TAM - r / 2, r };
  };

  function hexEm(x, y) {
    const { q, r } = paraAxial(x - TAM / 2, y - LADO);
    let rq = Math.round(q), rr = Math.round(r);
    const rs = Math.round(-q - r);
    const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs + q + r);
    if (dq > dr && dq > ds) rq = -rr - rs;
    else if (dr > ds) rr = -rq - rs;
    return { q: rq, r: rr };
  }

  const cantos = (c) => Array.from({ length: 6 }, (_, i) => {
    const a = Math.PI / 180 * (60 * i - 90);
    return { x: c.x + LADO * Math.cos(a), y: c.y + LADO * Math.sin(a) };
  });

  // Tamanho ímpar (1x1, 3x3) fica no centro do espaço. Tamanho par (2x2, 4x4) fica no encontro entre espaços.
  function encaixar(x, y, escala = 1, tipo = 'quadrado') {
    const par = escala % 2 === 0;
    if (!ehHex(tipo)) {
      const eixo = (v) => (par ? Math.round(v / TAM) * TAM : Math.floor(v / TAM) * TAM + TAM / 2);
      return { x: eixo(x), y: eixo(y) };
    }
    const h = hexEm(x, y);
    const centro = centroHex(h.q, h.r);
    if (!par) return centro;
    return cantos(centro).reduce((a, b) => (Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a));
  }

  // Distância em espaços. No hexagonal, conta os hexágonos do caminho; no quadrado, é a linha reta.
  function distancia(x1, y1, x2, y2, tipo = 'quadrado') {
    if (!ehHex(tipo)) return Math.hypot(x2 - x1, y2 - y1) / TAM;
    const { q, r } = paraAxial(x2 - x1, y2 - y1);
    const d = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
    return Math.abs(d - Math.round(d)) < 1e-6 ? Math.round(d) : d;
  }

  function tracar(ctx, larg, alt, tipo = 'quadrado') {
    ctx.beginPath();
    if (!ehHex(tipo)) {
      for (let x = 0; x <= larg; x += TAM) { ctx.moveTo(x, 0); ctx.lineTo(x, alt); }
      for (let y = 0; y <= alt; y += TAM) { ctx.moveTo(0, y); ctx.lineTo(larg, y); }
      return;
    }
    // Cada hexágono traça só 3 lados; os vizinhos completam os outros, sem linha dobrada
    for (let r = -1; r * LADO * 1.5 - LADO <= alt; r++) {
      const inicio = -Math.ceil(r / 2) - 1;
      for (let q = inicio; centroHex(q, r).x - TAM <= larg; q++) {
        const c = cantos(centroHex(q, r));
        ctx.moveTo(c[5].x, c[5].y);
        ctx.lineTo(c[0].x, c[0].y);
        ctx.lineTo(c[1].x, c[1].y);
        ctx.lineTo(c[2].x, c[2].y);
      }
    }
  }

  const unidade = (tipo) => (ehHex(tipo) ? 'hex' : 'q');

  return { TAM, METROS, normalizar, encaixar, distancia, tracar, unidade };
})();
