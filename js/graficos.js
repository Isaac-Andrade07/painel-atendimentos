// Gráficos desenhados direto no <canvas>, sem bibliotecas externas.

function cor(nome) {
  return getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
}

function prepararCanvas(canvas, altura) {
  const escala = window.devicePixelRatio || 1;
  const largura = canvas.clientWidth || canvas.parentElement.clientWidth;
  canvas.width = largura * escala;
  canvas.height = altura * escala;
  canvas.style.height = `${altura}px`;
  const ctx = canvas.getContext("2d");
  ctx.scale(escala, escala);
  ctx.clearRect(0, 0, largura, altura);
  ctx.font = `12px ${getComputedStyle(document.body).fontFamily}`;
  return { ctx, largura, altura };
}

// Converte "#rrggbb" ou "rgb(...)" em rgba com a transparência pedida.
function comAlfa(valor, alfa) {
  if (valor.startsWith("#")) {
    const h = valor.length === 4 ? valor.replace(/\w/g, c => c + c).slice(1) : valor.slice(1);
    const n = parseInt(h, 16);
    return `rgba(${n >> 16 & 255}, ${n >> 8 & 255}, ${n & 255}, ${alfa})`;
  }
  return valor.replace(/rgba?\(([^)]+)\)/, (_, v) => `rgba(${v.split(",").slice(0, 3).join(",")}, ${alfa})`);
}

// Desenha uma curva suave passando pelos pontos (spline monotônica, não "passa do ponto").
function curva(ctx, pontos) {
  const n = pontos.length;
  if (n < 2) return;
  const dx = [], dy = [], m = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pontos[i + 1].x - pontos[i].x;
    dy[i] = pontos[i + 1].y - pontos[i].y;
    m[i] = dy[i] / dx[i];
  }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  t[n - 1] = m[n - 2];
  ctx.moveTo(pontos[0].x, pontos[0].y);
  for (let i = 0; i < n - 1; i++) {
    const p = pontos[i], q = pontos[i + 1], d = dx[i] / 3;
    ctx.bezierCurveTo(p.x + d, p.y + t[i] * d, q.x - d, q.y - t[i + 1] * d, q.x, q.y);
  }
}

/**
 * Gráfico de área com uma ou mais séries.
 * series: [{ nome, valores: number[], cor: "--variavel" }]
 * rotulos: texto do eixo X para cada ponto.
 */
export function graficoArea(canvas, series, { rotulos = [], destaque = -1, altura = 260, dica } = {}) {
  const { ctx, largura } = prepararCanvas(canvas, altura);
  const margem = { topo: 10, base: 28, esq: 30, dir: 8 };
  const total = series[0]?.valores.length || 0;
  const maximo = Math.max(4, ...series.flatMap(s => s.valores));
  const teto = Math.ceil(maximo / 4) * 4;
  const areaAlt = altura - margem.topo - margem.base;
  const areaLarg = largura - margem.esq - margem.dir;
  const x = i => margem.esq + (total <= 1 ? areaLarg / 2 : (i / (total - 1)) * areaLarg);
  const y = v => margem.topo + areaAlt * (1 - v / teto);

  // Grade horizontal tracejada
  ctx.strokeStyle = cor("--borda");
  ctx.fillStyle = cor("--suave");
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  for (let k = 0; k <= 4; k++) {
    const v = (teto / 4) * k;
    const yy = Math.round(y(v)) + .5;
    ctx.beginPath();
    ctx.moveTo(margem.esq, yy);
    ctx.lineTo(largura - margem.dir, yy);
    ctx.stroke();
    ctx.fillText(String(v), 2, yy + 4);
  }
  ctx.setLineDash([]);

  // Rótulos do eixo X (no máximo ~8, para não encavalar)
  const salto = Math.max(1, Math.ceil(total / Math.max(2, Math.floor(areaLarg / 70))));
  for (let i = 0; i < total; i += salto) {
    const texto = String(rotulos[i] ?? i + 1);
    const meio = ctx.measureText(texto).width / 2;
    const cx = Math.min(largura - margem.dir - meio, Math.max(margem.esq + meio - 6, x(i)));
    ctx.textAlign = "center";
    ctx.fillText(texto, cx, altura - 8);
  }
  ctx.textAlign = "start";

  // Marca do dia de hoje
  if (destaque >= 0 && destaque < total) {
    ctx.strokeStyle = cor("--borda-forte");
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(x(destaque) + .5, margem.topo);
    ctx.lineTo(x(destaque) + .5, margem.topo + areaAlt);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Áreas: a primeira série fica atrás, as próximas por cima
  series.forEach(s => {
    const c = cor(s.cor);
    const pontos = s.valores.map((v, i) => ({ x: x(i), y: y(v) }));
    const grad = ctx.createLinearGradient(0, margem.topo, 0, margem.topo + areaAlt);
    grad.addColorStop(0, comAlfa(c, .38));
    grad.addColorStop(1, comAlfa(c, .03));

    ctx.beginPath();
    curva(ctx, pontos);
    ctx.lineTo(pontos.at(-1).x, margem.topo + areaAlt);
    ctx.lineTo(pontos[0].x, margem.topo + areaAlt);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    curva(ctx, pontos);
    ctx.strokeStyle = c;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  });

  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", series.map(s => `${s.nome}: ${s.valores.join(", ")}`).join(". "));

  // Guarda o necessário para a dica ao passar o mouse
  canvas._base = null;
  if (dica) dica.hidden = true;
  canvas._grafico = { series, rotulos, total, x, y, margem, areaAlt, dica };
  if (!canvas._ouvindo) {
    canvas._ouvindo = true;
    canvas.addEventListener("pointermove", e => mostrarDica(canvas, e));
    canvas.addEventListener("pointerleave", () => esconderDica(canvas));
  }
}

function mostrarDica(canvas, evento) {
  const g = canvas._grafico;
  if (!g || !g.total || !g.dica) return;
  const ret = canvas.getBoundingClientRect();
  const px = evento.clientX - ret.left;
  const passo = g.total > 1 ? (g.x(1) - g.x(0)) : 1;
  const i = Math.max(0, Math.min(g.total - 1, Math.round((px - g.x(0)) / passo)));

  // Redesenha a linha-guia por cima sem refazer o gráfico inteiro
  const ctx = canvas.getContext("2d");
  if (!canvas._base) canvas._base = ctx.getImageData(0, 0, canvas.width, canvas.height);
  else ctx.putImageData(canvas._base, 0, 0);
  ctx.save();
  ctx.strokeStyle = cor("--borda-forte");
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(g.x(i) + .5, g.margem.topo);
  ctx.lineTo(g.x(i) + .5, g.margem.topo + g.areaAlt);
  ctx.stroke();
  g.series.forEach(s => {
    ctx.beginPath();
    ctx.arc(g.x(i), g.y(s.valores[i]), 3.5, 0, Math.PI * 2);
    ctx.fillStyle = cor("--card");
    ctx.fill();
    ctx.strokeStyle = cor(s.cor);
    ctx.lineWidth = 2;
    ctx.stroke();
  });
  ctx.restore();

  const el = g.dica;
  el.innerHTML = `<strong>${g.rotulos[i] ?? ""}</strong>` + g.series
    .map(s => `<div><i style="--c:var(${s.cor})"></i>${s.nome}<b>${s.valores[i]}</b></div>`).join("");
  el.hidden = false;
  const largura = el.offsetWidth;
  let esquerda = g.x(i) + 12;
  if (esquerda + largura > canvas.clientWidth) esquerda = g.x(i) - largura - 12;
  el.style.left = `${Math.max(0, esquerda)}px`;
  el.style.top = `${g.margem.topo}px`;
}

function esconderDica(canvas) {
  const g = canvas._grafico;
  if (canvas._base) canvas.getContext("2d").putImageData(canvas._base, 0, 0);
  if (g?.dica) g.dica.hidden = true;
}

// Gráfico de rosca com o total no centro.
export function graficoRosca(canvas, partes, { altura = 200 } = {}) {
  const { ctx, largura } = prepararCanvas(canvas, altura);
  const total = partes.reduce((s, p) => s + p.valor, 0);
  const cx = largura / 2;
  const cy = altura / 2;
  const espessura = 18;
  const raio = Math.min(cx, cy) - espessura / 2 - 4;
  const fonte = getComputedStyle(document.body).fontFamily;

  ctx.lineWidth = espessura;
  ctx.strokeStyle = cor("--muted");
  ctx.beginPath();
  ctx.arc(cx, cy, raio, 0, Math.PI * 2);
  ctx.stroke();

  const visiveis = partes.filter(p => p.valor > 0);
  const folga = visiveis.length > 1 ? 0.035 : 0;
  let inicio = -Math.PI / 2;
  ctx.lineCap = visiveis.length > 1 ? "round" : "butt";
  visiveis.forEach(p => {
    const fatia = (p.valor / total) * Math.PI * 2;
    const a = inicio + folga, b = inicio + fatia - folga;
    if (b > a) {
      ctx.strokeStyle = p.cor;
      ctx.beginPath();
      ctx.arc(cx, cy, raio, a, b);
      ctx.stroke();
    }
    inicio += fatia;
  });
  ctx.lineCap = "butt";

  ctx.fillStyle = cor("--texto");
  ctx.textAlign = "center";
  ctx.font = `600 28px ${fonte}`;
  ctx.fillText(total, cx, cy + 6);
  ctx.font = `12px ${fonte}`;
  ctx.fillStyle = cor("--suave");
  ctx.fillText("atendimentos", cx, cy + 24);
  ctx.textAlign = "start";

  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", partes.map(p => `${p.rotulo}: ${p.valor}`).join(", "));
}
