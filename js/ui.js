// Funções que montam o HTML de cada tela a partir do estado.

import {
  STATUS, PRIORIDADES, TRANSICOES, statusReal, situacaoSla, prazoSla, estaAtrasado,
  calcularKpis, variacao, contagemPorDia, ranking, ocupacao, doMes, mesAnterior, dataISO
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

function renderAlertas(estado) {
  const hoje = dataISO();
  const abertos = estado.atendimentos;
  const itens = [];
  const estourados = abertos.filter(a => situacaoSla(a) === "estourado").length;
  const risco = abertos.filter(a => situacaoSla(a) === "em-risco").length;
  const atrasados = abertos.filter(a => estaAtrasado(a, hoje)).length;
  const hojeSemEquipe = abertos.filter(a => a.data === hoje && statusReal(a) === "sem-equipe").length;
  const pendentes = abertos.filter(a => a.status === "pendente").length;
  const lotadas = estado.equipes.filter(e => ocupacao(abertos, e, hoje).livre < 0).map(e => e.nome);

  if (estourados) itens.push(["var(--vermelho)", `${estourados} atendimento(s) com SLA estourado.`]);
  if (hojeSemEquipe) itens.push(["var(--vermelho)", `${hojeSemEquipe} atendimento(s) hoje ainda sem equipe.`]);
  if (atrasados) itens.push(["var(--amarelo)", `${atrasados} atendimento(s) com data vencida e não finalizado(s).`]);
  if (risco) itens.push(["var(--amarelo)", `${risco} atendimento(s) perto de estourar o SLA.`]);
  if (lotadas.length) itens.push(["var(--amarelo)", `Acima da capacidade hoje: ${lotadas.join(", ")}.`]);
  if (pendentes) itens.push(["var(--azul)", `${pendentes} atendimento(s) aguardando agendamento.`]);

  $("alertas").innerHTML = itens.length
    ? itens.map(([c, t]) => `<li style="--c:${c}">${esc(t)}</li>`).join("")
    : `<li class="ok">Tudo em dia. Nenhum ponto de atenção.</li>`;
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

export function renderTabela(itens, equipes, ordem) {
  $("tabelaCorpo").innerHTML = itens.map(a => `
    <tr data-id="${a.id}" class="${estaAtrasado(a) ? "atrasado" : ""}" tabindex="0">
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
      <div>
        <span class="dica">Histórico</span>
        <ul class="timeline">
          ${[...a.historico].reverse().map(h => `<li><time>${formatarDataHora(h.em)}</time>${esc(h.texto)}</li>`).join("")}
        </ul>
      </div>
    </div>
    <footer>
      <button class="btn" data-excluir>Excluir</button>
      <button class="btn primario" data-editar>Editar</button>
    </footer>`;
}

// ---------- Formulário ----------

export function preencherFormulario(form, a, estado) {
  preencherSelect(form.prioridade, Object.entries(PRIORIDADES).map(([k, p]) => [k, `${p.nome} (SLA ${p.slaHoras}h)`]));
  preencherSelect(form.equipeId, estado.equipes.map(e => [e.id, e.nome]), "Sem equipe por enquanto");
  $("listaClientes").innerHTML = [...new Set(estado.atendimentos.map(x => x.cliente))]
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
  $("tituloForm").textContent = a ? `Editar ${a.protocolo}` : "Novo atendimento";
  mostrarMensagens([], []);
}

export function mostrarMensagens(erros, avisos) {
  $("mensagensForm").innerHTML =
    erros.map(t => `<li style="--c:var(--vermelho)">${esc(t)}</li>`).join("") +
    avisos.map(t => `<li style="--c:var(--amarelo)">${esc(t)}</li>`).join("");
}
