// Funções que montam o HTML de cada tela a partir do estado.

import {
  STATUS, PRIORIDADES, TRANSICOES, statusReal, situacaoSla, prazoSla, estaAtrasado,
  calcularKpis, variacao, contagemPorDia, ranking, ocupacao, doMes, mesAnterior, dataISO,
  desempenhoPorEquipe, slaPorPrioridade, contagemPorDiaSemana, diasDoCalendario, resumoCliente
} from "./regras.js";
import { graficoArea, graficoRosca } from "./graficos.js";

export const COR_STATUS = {
  "pendente": "var(--vermelho)",
  "sem-equipe": "var(--amarelo)",
  "agendado": "var(--azul)",
  "em-andamento": "var(--roxo)",
  "concluido": "var(--verde)",
  "cancelado": "var(--cinza)"
};

const COR_PRIORIDADE = {
  urgente: "var(--vermelho)", alta: "var(--amarelo)", media: "var(--azul)", baixa: "var(--cinza)"
};

const SLA = {
  "no-prazo": ["No prazo", "var(--verde)"],
  "em-risco": ["Em risco", "var(--amarelo)"],
  "estourado": ["Estourado", "var(--vermelho)"],
  "cumprido": ["Cumprido", "var(--verde)"],
  "violado": ["Fora do prazo", "var(--vermelho)"],
  "n/a": ["Não se aplica", "var(--cinza)"]
};

const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const $ = id => document.getElementById(id);
const icone = (nome, classe = "") => `<svg class="${classe}" aria-hidden="true"><use href="#i-${nome}"/></svg>`;

// ---------- Utilitários ----------

export function esc(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const badge = (texto, cor) => `<span class="badge" style="--c:${cor}">${esc(texto)}</span>`;
export const badgeStatus = a => badge(STATUS[statusReal(a)], COR_STATUS[statusReal(a)]);
const badgePrioridade = a => badge(PRIORIDADES[a.prioridade].nome, COR_PRIORIDADE[a.prioridade]);
const badgeSla = a => badge(...SLA[situacaoSla(a)]);

export function formatarData(iso) {
  if (!iso) return "—";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

function formatarDataHora(iso) {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

const pct = v => `${Math.round(v * 100)}%`;
const nomeEquipe = (equipes, id) => equipes.find(e => e.id === id)?.nome || "—";

export function toast(mensagem, tipo = "info") {
  const cores = { info: "var(--azul)", ok: "var(--verde)", erro: "var(--vermelho)" };
  const el = document.createElement("div");
  el.className = "toast";
  el.style.setProperty("--c", cores[tipo]);
  el.textContent = mensagem;
  $("toasts").append(el);
  setTimeout(() => el.remove(), 3500);
}

export function confirmar(texto) {
  const modal = $("modalConfirmar");
  $("textoConfirmar").textContent = texto;
  modal.returnValue = "";
  modal.showModal();
  return new Promise(resolve => {
    modal.addEventListener("close", () => resolve(modal.returnValue === "sim"), { once: true });
  });
}

export function preencherSelect(select, opcoes, primeira) {
  const valor = select.value;
  select.innerHTML = (primeira ? `<option value="">${esc(primeira)}</option>` : "") +
    opcoes.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("");
  if ([...select.options].some(o => o.value === valor)) select.value = valor;
}

// Número de atendimentos ainda em aberto, mostrado ao lado de "Atendimentos" no menu.
export function renderContador(estado) {
  const abertos = estado.atendimentos.filter(a => ["pendente", "agendado", "em-andamento"].includes(a.status)).length;
  $("contAbertos").textContent = abertos || "";
  $("resumoLateral").textContent = abertos ? `${abertos} em aberto agora` : "Atendimento e campo";
}

// ---------- Dashboard ----------

/**
 * Cartão de indicador.
 * textos: [quando melhora, quando piora, quando fica igual]
 */
function cartaoKpi(rotulo, valor, { anterior, formato = v => v, inverso = false, textos = [], descricao = "", pilula } = {}) {
  let selo = "";
  let linha = "";
  if (anterior !== undefined) {
    const v = variacao(valor, anterior);
    const melhor = inverso ? v < 0 : v > 0;
    const classe = v === 0 ? "" : melhor ? "sobe" : "desce";
    const seta = v >= 0 ? "sobe" : "desce";
    const sinal = v > 0 ? "+" : v < 0 ? "−" : "";
    selo = `<span class="kpi-pilula ${classe}" title="Comparado ao mês anterior">${icone(seta)}${sinal}${pct(Math.abs(v))}</span>`;
    const texto = v === 0 ? (textos[2] || "Estável em relação ao mês anterior") : melhor ? textos[0] : textos[1];
    linha = `<p class="kpi-linha">${esc(texto)}${v === 0 ? "" : icone(seta, classe)}</p>`;
  } else if (pilula) {
    selo = `<span class="kpi-pilula ${pilula.classe || ""}">${esc(pilula.texto)}</span>`;
    linha = `<p class="kpi-linha">${esc(textos[0] || "")}</p>`;
  }
  return `<div class="kpi">
    <span class="kpi-rotulo">${esc(rotulo)}</span>
    <div class="kpi-topo"><strong class="kpi-valor">${esc(formato(valor))}</strong>${selo}</div>
    ${linha}
    <p class="kpi-desc">${esc(descricao)}</p>
  </div>`;
}

export function renderDashboard(estado, mes, periodo = "mes") {
  const lista = doMes(estado.atendimentos, mes);
  const antes = doMes(estado.atendimentos, mesAnterior(mes));
  const k = calcularKpis(lista);
  const ka = calcularKpis(antes);

  $("kpis").innerHTML = [
    cartaoKpi("Recebidos no mês", k.total, {
      anterior: ka.total,
      textos: ["Mais demanda que no mês passado", "Menos demanda que no mês passado"],
      descricao: "Atendimentos com data neste mês"
    }),
    cartaoKpi("Em aberto", k.abertos, {
      pilula: k.slaEstourados
        ? { texto: `${k.slaEstourados} estourado(s)`, classe: "desce" }
        : { texto: "SLA em dia", classe: "sobe" },
      textos: [k.abertos ? "Aguardando conclusão" : "Nada pendente"],
      descricao: "Falta agendar, agendados e em andamento"
    }),
    cartaoKpi("Taxa de conclusão", k.taxaConclusao, {
      anterior: ka.taxaConclusao, formato: pct,
      textos: ["Ritmo de conclusão subiu", "Ritmo de conclusão caiu"],
      descricao: "Concluídos sobre os não cancelados"
    }),
    cartaoKpi("Concluídos no SLA", k.percentualSla, {
      anterior: ka.percentualSla, formato: pct,
      textos: ["Mais entregas dentro do prazo", "Menos entregas dentro do prazo"],
      descricao: "Finalizados antes do prazo da prioridade"
    }),
    cartaoKpi("Tempo médio de conclusão", k.tempoMedioHoras, {
      anterior: ka.tempoMedioHoras, inverso: true, formato: h => `${h.toFixed(1)} h`,
      textos: ["Conclusões mais rápidas", "Conclusões mais lentas"],
      descricao: "Da abertura até a conclusão"
    })
  ].join("");

  renderGraficoDias(lista, mes, periodo);

  const partes = Object.keys(STATUS).map(s => ({ rotulo: STATUS[s], valor: k.porStatus[s], cor: corCss(COR_STATUS[s]) }));
  graficoRosca($("grafRosca"), partes);
  $("legendaRosca").innerHTML = Object.keys(STATUS)
    .map(s => `<li style="--c:${COR_STATUS[s]}"><i></i>${STATUS[s]}<b>${k.porStatus[s]}</b></li>`).join("");

  renderAlertas(estado);

  const rank = ranking(lista, "cliente");
  const max = Math.max(1, ...rank.map(r => r.total));
  $("rankClientes").innerHTML = rank.length
    ? rank.map(r => barraH(r.nome, r.total, r.total / max)).join("")
    : `<p class="vazio">Sem dados neste mês.</p>`;

  const hoje = dataISO();
  $("ocupacaoHoje").innerHTML = estado.equipes.length
    ? estado.equipes.map(e => {
      const o = ocupacao(estado.atendimentos, e, hoje);
      return barraH(e.nome, `${o.usados}/${o.capacidade}`, o.usados / o.capacidade, corOcupacao(o));
    }).join("")
    : `<p class="vazio">Nenhuma equipe cadastrada.</p>`;
}

function renderGraficoDias(lista, mes, periodo) {
  const hoje = dataISO();
  const agendados = contagemPorDia(lista, mes);
  const concluidos = contagemPorDia(lista.filter(a => a.status === "concluido"), mes);
  const nomeMes = MESES[Number(mes.slice(5, 7)) - 1];
  const rotulos = agendados.map((_, i) => `${i + 1} ${nomeMes}`);

  // Para "últimos N dias", o recorte termina hoje (se for o mês atual) ou no fim do mês.
  let inicio = 0;
  let fim = agendados.length;
  if (periodo !== "mes") {
    if (hoje.startsWith(mes)) fim = Number(hoje.slice(8, 10));
    inicio = Math.max(0, fim - Number(periodo));
  }
  const destaque = hoje.startsWith(mes) ? Number(hoje.slice(8, 10)) - 1 - inicio : -1;

  graficoArea($("grafArea"), [
    { nome: "Agendados", valores: agendados.slice(inicio, fim), cor: "--primaria" },
    { nome: "Concluídos", valores: concluidos.slice(inicio, fim), cor: "--primaria-forte" }
  ], { rotulos: rotulos.slice(inicio, fim), destaque, dica: $("dicaGrafico") });

  const totalPeriodo = agendados.slice(inicio, fim).reduce((s, v) => s + v, 0);
  const textoPeriodo = periodo === "mes" ? "no mês" : `nos últimos ${periodo} dias`;
  $("subGrafico").textContent = `${totalPeriodo} atendimento(s) agendado(s) ${textoPeriodo}`;
}

// Lista de pontos de atenção, usada no dashboard e no sino da barra superior.
export function alertasDe(estado) {
  const hoje = dataISO();
  const todos = estado.atendimentos;
  const itens = [];
  const estourados = todos.filter(a => situacaoSla(a) === "estourado").length;
  const risco = todos.filter(a => situacaoSla(a) === "em-risco").length;
  const atrasados = todos.filter(a => estaAtrasado(a, hoje)).length;
  const hojeSemEquipe = todos.filter(a => a.data === hoje && statusReal(a) === "sem-equipe").length;
  const pendentes = todos.filter(a => a.status === "pendente").length;
  const lotadas = estado.equipes.filter(e => ocupacao(todos, e, hoje).livre < 0).map(e => e.nome);

  if (estourados) itens.push({ cor: "var(--vermelho)", texto: `${estourados} atendimento(s) com SLA estourado.`, rota: "atendimentos" });
  if (hojeSemEquipe) itens.push({ cor: "var(--vermelho)", texto: `${hojeSemEquipe} atendimento(s) hoje ainda sem equipe.`, rota: "atendimentos", status: "sem-equipe" });
  if (atrasados) itens.push({ cor: "var(--amarelo)", texto: `${atrasados} atendimento(s) com data vencida e não finalizado(s).`, rota: "atendimentos" });
  if (risco) itens.push({ cor: "var(--amarelo)", texto: `${risco} atendimento(s) perto de estourar o SLA.`, rota: "atendimentos" });
  if (lotadas.length) itens.push({ cor: "var(--amarelo)", texto: `Acima da capacidade hoje: ${lotadas.join(", ")}.`, rota: "equipes" });
  if (pendentes) itens.push({ cor: "var(--azul)", texto: `${pendentes} atendimento(s) aguardando agendamento.`, rota: "atendimentos", status: "pendente" });
  return itens;
}

const itemAlerta = i => `<li style="--c:${i.cor}" data-rota-alerta="${i.rota}" data-status-alerta="${i.status || ""}">${esc(i.texto)}</li>`;
const semAlertas = `<li class="ok">Tudo em dia. Nenhum ponto de atenção.</li>`;

function renderAlertas(estado) {
  const itens = alertasDe(estado);
  $("alertas").innerHTML = itens.length ? itens.map(itemAlerta).join("") : semAlertas;
}

export function renderAvisos(estado) {
  const itens = alertasDe(estado);
  $("listaAvisos").innerHTML = itens.length ? itens.map(itemAlerta).join("") : semAlertas;
  const urgentes = itens.filter(i => i.cor === "var(--vermelho)").length || itens.length;
  $("qtdAvisos").hidden = !itens.length;
  $("qtdAvisos").textContent = urgentes;
}

function barraH(nome, valor, fracao, cor = "var(--azul)") {
  return `<div class="barra-h"><span class="nome" title="${esc(nome)}">${esc(nome)}</span>
    <div class="trilho"><div class="preench" style="width:${Math.min(100, fracao * 100)}%;--c:${cor}"></div></div>
    <b>${esc(valor)}</b></div>`;
}

function corOcupacao(o) {
  if (o.livre < 0) return "var(--vermelho)";
  if (o.livre === 0) return "var(--amarelo)";
  return "var(--verde)";
}

// O canvas não entende var(--x), então convertemos para a cor real.
function corCss(valor) {
  const nome = valor.match(/var\((--[\w-]+)\)/)?.[1];
  return nome ? getComputedStyle(document.documentElement).getPropertyValue(nome).trim() : valor;
}

// ---------- Tabela ----------

export function renderTabela(itens, equipes, ordem, selecionados = new Set()) {
  $("tabelaCorpo").innerHTML = itens.map(a => `
    <tr data-id="${a.id}" class="${estaAtrasado(a) ? "atrasado" : ""} ${selecionados.has(a.id) ? "selecionado" : ""}" tabindex="0">
      <td class="col-check"><input type="checkbox" data-selecionar="${a.id}" ${selecionados.has(a.id) ? "checked" : ""} aria-label="Selecionar ${esc(a.protocolo)}"></td>
      <td class="protocolo">${esc(a.protocolo)}</td>
      <td>${formatarData(a.data)} ${esc(a.hora)}</td>
      <td><span class="cliente">${esc(a.cliente)}</span></td>
      <td>${esc(a.servico)}</td>
      <td>${badgePrioridade(a)}</td>
      <td>${esc(nomeEquipe(equipes, a.equipeId))}</td>
      <td>${badgeStatus(a)}</td>
      <td>${badgeSla(a)}</td>
    </tr>`).join("");
  $("tabelaVazia").hidden = itens.length > 0;
  const marcados = itens.filter(a => selecionados.has(a.id)).length;
  $("checkTodos").checked = itens.length > 0 && marcados === itens.length;
  $("checkTodos").indeterminate = marcados > 0 && marcados < itens.length;

  document.querySelectorAll("th[data-campo]").forEach(th => {
    th.querySelector(".seta")?.remove();
    if (th.dataset.campo === ordem.campo) {
      th.insertAdjacentHTML("beforeend", `<span class="seta">${ordem.direcao === "asc" ? "↑" : "↓"}</span>`);
    }
  });
}

export function renderPaginacao({ pagina, totalPaginas }, total) {
  $("paginacao").innerHTML = `
    <span>${total} atendimento(s) · página ${pagina} de ${totalPaginas}</span>
    <div>
      <button class="btn mini" data-pagina="${pagina - 1}" ${pagina <= 1 ? "disabled" : ""}>Anterior</button>
      <button class="btn mini" data-pagina="${pagina + 1}" ${pagina >= totalPaginas ? "disabled" : ""}>Próxima</button>
    </div>`;
}

export function renderLote(selecionados, equipes) {
  $("barraLote").hidden = selecionados.size === 0;
  $("qtdLote").textContent = `${selecionados.size} selecionado(s)`;
  preencherSelect($("loteEquipe"), equipes.map(e => [e.id, e.nome]), "Sem equipe");
}

// ---------- Agenda ----------

export function renderAgenda(estado, mes) {
  const [ano, m] = mes.split("-").map(Number);
  $("tituloAgenda").textContent = `Agenda de ${MESES_LONGOS[m - 1]} de ${ano}`;
  const hoje = dataISO();
  const porDia = new Map();
  estado.atendimentos
    .filter(a => a.data && a.status !== "cancelado")
    .sort((x, y) => (x.hora || "99").localeCompare(y.hora || "99"))
    .forEach(a => porDia.set(a.data, [...(porDia.get(a.data) || []), a]));

  const cabecalho = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map(d => `<div class="cal-semana">${d}</div>`).join("");
  const dias = diasDoCalendario(mes).map(dia => {
    const itens = porDia.get(dia) || [];
    const classes = ["cal-dia", dia.startsWith(mes) ? "" : "fora", dia === hoje ? "hoje" : ""].join(" ");
    const visiveis = itens.slice(0, 3).map(a => `
      <button class="cal-item" data-id="${a.id}" style="--c:${COR_STATUS[statusReal(a)]}" title="${esc(`${a.hora} ${a.cliente} · ${a.servico}`)}">
        <b>${esc(a.hora || "--:--")}</b><span>${esc(a.cliente)}</span>
      </button>`).join("");
    const resto = itens.length > 3 ? `<span class="cal-mais">+${itens.length - 3} atendimento(s)</span>` : "";
    return `<div class="${classes}" data-dia="${dia}"><span class="cal-num">${Number(dia.slice(8))}</span>${visiveis}${resto}</div>`;
  }).join("");
  $("calendario").innerHTML = cabecalho + dias;
}

// ---------- Clientes ----------

export function renderClientes(estado, busca = "") {
  const termo = busca.trim().toLowerCase();
  const lista = estado.clientes
    .filter(c => !termo || `${c.nome} ${c.contato} ${c.cidade}`.toLowerCase().includes(termo))
    .sort((x, y) => x.nome.localeCompare(y.nome));
  $("tabelaClientes").innerHTML = lista.map(c => {
    const r = resumoCliente(estado.atendimentos, c.nome);
    return `<tr>
      <td><span class="contato"><span class="cliente">${esc(c.nome)}</span><small>${esc(c.cidade || "Cidade não informada")}</small></span></td>
      <td><span class="contato">${esc(c.contato || "—")}<small>${esc(c.telefone || c.email || "")}</small></span></td>
      <td class="num">${r.total}${r.abertos ? ` <span class="badge" style="--c:var(--azul)">${r.abertos} em aberto</span>` : ""}</td>
      <td>${formatarData(r.ultimo)}</td>
      <td><button class="btn mini" data-ver-cliente="${esc(c.nome)}">Ver</button>
          <button class="btn mini" data-editar-cliente="${c.id}">Editar</button>
          <button class="btn mini" data-excluir-cliente="${c.id}">Excluir</button></td>
    </tr>`;
  }).join("") || `<tr><td colspan="5" class="vazio">${termo ? "Nenhum cliente encontrado." : "Nenhum cliente cadastrado."}</td></tr>`;
}

export function preencherCliente(form, c) {
  form.reset();
  form.id.value = c?.id || "";
  ["nome", "contato", "telefone", "email", "cidade", "observacoes"].forEach(k => { form[k].value = c?.[k] || ""; });
  $("tituloFormCliente").textContent = c ? `Editar ${c.nome}` : "Novo cliente";
  $("mensagensCliente").innerHTML = "";
}

export function mensagensCliente(erros) {
  $("mensagensCliente").innerHTML = erros.map(t => `<li style="--c:var(--vermelho)">${esc(t)}</li>`).join("");
}

// ---------- Relatórios ----------

export function renderRelatorios(estado, mes) {
  const lista = doMes(estado.atendimentos, mes);
  const [ano, m] = mes.split("-").map(Number);
  $("subRelatorio").textContent = `${lista.length} atendimento(s) em ${MESES_LONGOS[m - 1]} de ${ano}`;

  const desempenho = desempenhoPorEquipe(lista, estado.equipes);
  $("tabelaDesempenho").innerHTML = desempenho.map(d => `<tr>
      <td><span class="cliente">${esc(d.nome)}</span></td>
      <td class="num">${d.total}</td>
      <td class="num">${d.concluidos}</td>
      <td>${d.concluidos ? barraMini(d.percentualSla) : "—"}</td>
      <td class="num">${d.concluidos ? `${d.tempoMedioHoras.toFixed(1)} h` : "—"}</td>
    </tr>`).join("") || `<tr><td colspan="5" class="vazio">Nenhuma equipe cadastrada.</td></tr>`;

  const sla = slaPorPrioridade(lista);
  $("slaPrioridade").innerHTML = sla.some(s => s.concluidos)
    ? sla.map(s => barraH(`${PRIORIDADES[s.prioridade].nome} (${PRIORIDADES[s.prioridade].slaHoras}h)`,
      s.concluidos ? pct(s.percentualSla) : "—", s.percentualSla, corSla(s.percentualSla))).join("")
    : `<p class="vazio">Nenhum atendimento concluído neste mês.</p>`;

  const servicos = ranking(lista, "servico", 8);
  const maxServ = Math.max(1, ...servicos.map(s => s.total));
  $("porServico").innerHTML = servicos.length
    ? servicos.map(s => barraH(s.nome, s.total, s.total / maxServ, "var(--roxo)")).join("")
    : `<p class="vazio">Sem dados neste mês.</p>`;

  const semana = contagemPorDiaSemana(lista);
  const ordem = [1, 2, 3, 4, 5, 6, 0];
  const nomes = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const maxSem = Math.max(1, ...semana);
  $("porSemana").innerHTML = ordem.map(d =>
    `<div><b>${semana[d]}</b><i style="height:${(semana[d] / maxSem) * 100}%"></i>${nomes[d]}</div>`).join("");

  const rank = ranking(lista, "cliente");
  const max = Math.max(1, ...rank.map(r => r.total));
  $("rankRelatorio").innerHTML = rank.length
    ? rank.map(r => barraH(r.nome, r.total, r.total / max)).join("")
    : `<p class="vazio">Sem dados neste mês.</p>`;

  return { desempenho, sla, servicos, semana };
}

const corSla = v => (v >= 0.85 ? "var(--verde)" : v >= 0.6 ? "var(--amarelo)" : "var(--vermelho)");

function barraMini(fracao) {
  return `<div class="ocup"><div class="trilho"><div class="preench" style="width:${fracao * 100}%;--c:${corSla(fracao)}"></div></div>${pct(fracao)}</div>`;
}

// ---------- Kanban ----------

export const COLUNAS_KANBAN = ["pendente", "agendado", "em-andamento", "concluido"];

export function renderKanban(estado) {
  const visiveis = estado.atendimentos
    .filter(a => a.status !== "cancelado")
    .filter(a => a.status !== "concluido" || (a.concluidoEm && Date.now() - new Date(a.concluidoEm) < 7 * 864e5));

  $("kanban").innerHTML = COLUNAS_KANBAN.map(status => {
    const cartoes = visiveis
      .filter(a => a.status === status)
      .sort((x, y) => PRIORIDADES[y.prioridade].peso - PRIORIDADES[x.prioridade].peso);
    const titulo = status === "concluido" ? "Concluído (7 dias)" : STATUS[status];
    return `<div class="coluna" data-status="${status}">
      <h3>${titulo}<span>${cartoes.length}</span></h3>
      ${cartoes.map(a => `
        <div class="cartao" draggable="true" data-id="${a.id}" style="--c:${COR_PRIORIDADE[a.prioridade]}">
          <span class="protocolo">${esc(a.protocolo)}</span>
          <strong>${esc(a.cliente)}</strong>
          ${esc(a.servico)}
          <div class="meta"><span>${formatarData(a.data)}</span><span>${esc(nomeEquipe(estado.equipes, a.equipeId))}</span></div>
          <div class="meta">${badgePrioridade(a)}${badgeSla(a)}</div>
        </div>`).join("")}
    </div>`;
  }).join("");
}

// ---------- Equipes ----------

export function renderEquipes(estado) {
  const hoje = dataISO();
  $("listaEquipes").innerHTML = estado.equipes.map(e => {
    const o = ocupacao(estado.atendimentos, e, hoje);
    const abertos = estado.atendimentos.filter(a => a.equipeId === e.id && ["agendado", "em-andamento"].includes(a.status)).length;
    return `<tr data-equipe="${e.id}">
      <td><span class="cliente">${esc(e.nome)}</span></td>
      <td>${e.capacidadeDia}</td>
      <td><div class="ocup"><div class="trilho"><div class="preench" style="width:${Math.min(100, o.usados / o.capacidade * 100)}%;--c:${corOcupacao(o)}"></div></div>${o.usados}/${o.capacidade}</div></td>
      <td>${abertos}</td>
      <td><button class="btn mini" data-editar-equipe="${e.id}">Editar</button>
          <button class="btn mini" data-excluir-equipe="${e.id}">Excluir</button></td>
    </tr>`;
  }).join("") || `<tr><td colspan="5" class="vazio">Nenhuma equipe cadastrada.</td></tr>`;
}

// ---------- Detalhe ----------

export function renderDetalhe(a, equipes) {
  const prazo = prazoSla(a);
  const proximos = TRANSICOES[a.status];
  $("conteudoDetalhe").innerHTML = `
    <header>
      <div><span class="protocolo">${esc(a.protocolo)}</span><h2>${esc(a.cliente)} · ${esc(a.servico)}</h2></div>
      <button type="button" class="btn-icone" data-fechar aria-label="Fechar">${icone("x")}</button>
    </header>
    <div class="detalhe-corpo">
      <div class="info">
        <div><span>Status</span>${badgeStatus(a)}</div>
        <div><span>Prioridade</span>${badgePrioridade(a)}</div>
        <div><span>SLA</span>${badgeSla(a)}</div>
        <div><span>Data</span>${formatarData(a.data)} ${esc(a.hora)}</div>
        <div><span>Equipe</span>${esc(nomeEquipe(equipes, a.equipeId))}</div>
        <div><span>Prazo do SLA</span>${formatarDataHora(prazo)}</div>
      </div>
      ${a.observacoes ? `<div><span class="dica">Observações</span><p>${esc(a.observacoes)}</p></div>` : ""}
      ${proximos.length ? `<div><span class="dica">Mudar status para</span><div class="acoes-status">
        ${proximos.map(s => `<button class="btn mini" data-mudar="${s}"><span class="badge" style="--c:${COR_STATUS[s]};border:0;padding:0;height:auto;background:none">${STATUS[s]}</span></button>`).join("")}
      </div></div>` : ""}
      <form class="nota" id="formNota">
        <input name="nota" maxlength="500" placeholder="Escreva uma anotação para o histórico" aria-label="Nova anotação">
        <button class="btn" type="submit">Anotar</button>
      </form>
      <div>
        <span class="dica">Histórico</span>
        <ul class="timeline">
          ${[...a.historico].reverse().map(h => `<li><time>${formatarDataHora(h.em)}</time>${esc(h.texto)}</li>`).join("")}
        </ul>
      </div>
    </div>
    <footer>
      <button class="btn perigo-texto" data-excluir>Excluir</button>
      <button class="btn" data-duplicar><svg><use href="#i-copia"/></svg>Duplicar</button>
      <button class="btn primario" data-editar>Editar</button>
    </footer>`;
}

// ---------- Formulário ----------

export function preencherFormulario(form, a, estado) {
  preencherSelect(form.prioridade, Object.entries(PRIORIDADES).map(([k, p]) => [k, `${p.nome} (SLA ${p.slaHoras}h)`]));
  preencherSelect(form.equipeId, estado.equipes.map(e => [e.id, e.nome]), "Sem equipe por enquanto");
  $("listaClientes").innerHTML = estado.clientes.map(c => c.nome).sort()
    .map(c => `<option value="${esc(c)}">`).join("");

  form.reset();
  form.id.value = a?.id || "";
  form.cliente.value = a?.cliente || "";
  form.servico.value = a?.servico || "";
  form.prioridade.value = a?.prioridade || "media";
  form.equipeId.value = a?.equipeId || "";
  form.data.value = a?.data || "";
  form.hora.value = a?.hora || "";
  form.observacoes.value = a?.observacoes || "";
  $("tituloForm").textContent = a?.id ? `Editar ${a.protocolo}` : "Novo atendimento";
  mostrarMensagens([], []);
}

export function mostrarMensagens(erros, avisos) {
  $("mensagensForm").innerHTML =
    erros.map(t => `<li style="--c:var(--vermelho)">${esc(t)}</li>`).join("") +
    avisos.map(t => `<li style="--c:var(--amarelo)">${esc(t)}</li>`).join("");
}
