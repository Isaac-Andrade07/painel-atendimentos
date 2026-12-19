// Ponto de entrada: liga os eventos da página às regras e ao estado.

import * as store from "./store.js";
import {
  STATUS, PRIORIDADES, validar, filtrar, ordenar, paginar, doMes, statusReal, situacaoSla, paraCsv, dataISO,
  mesAnterior, mesSeguinte, validarCliente
} from "./regras.js";
import * as ui from "./ui.js";

const $ = id => document.getElementById(id);
const ROTAS = ["dashboard", "atendimentos", "agenda", "quadro", "clientes", "equipes", "relatorios"];
const celular = () => window.matchMedia("(max-width: 900px)").matches;

const tela = {
  rota: "dashboard",
  mes: dataISO().slice(0, 7),
  periodo: "mes",
  agendaMes: dataISO().slice(0, 7),
  selecionados: new Set(),
  idsPagina: [],
  ordem: { campo: "data", direcao: "desc" },
  pagina: 1,
  detalheId: null
};

// ---------- Renderização ----------

function render() {
  const estado = store.obterEstado();
  atualizarFiltros(estado);
  ui.renderContador(estado);
  ui.renderAvisos(estado);
  if (tela.rota === "dashboard") ui.renderDashboard(estado, tela.mes, tela.periodo);
  if (tela.rota === "atendimentos") renderLista(estado);
  if (tela.rota === "agenda") ui.renderAgenda(estado, tela.agendaMes);
  if (tela.rota === "quadro") ui.renderKanban(estado);
  if (tela.rota === "clientes") ui.renderClientes(estado, $("buscaCliente").value);
  if (tela.rota === "equipes") ui.renderEquipes(estado);
  if (tela.rota === "relatorios") ui.renderRelatorios(estado, tela.mes);
  if (tela.detalheId && $("modalDetalhe").open) {
    const a = store.buscarAtendimento(tela.detalheId);
    a ? ui.renderDetalhe(a, estado.equipes) : $("modalDetalhe").close();
  }
}

function renderLista(estado) {
  const filtros = {
    busca: $("fBusca").value,
    status: $("fStatus").value,
    prioridade: $("fPrioridade").value,
    equipeId: $("fEquipe").value
  };
  const lista = ordenar(filtrar(estado.atendimentos, filtros), tela.ordem.campo, tela.ordem.direcao);
  const pagina = paginar(lista, tela.pagina, 10);
  tela.pagina = pagina.pagina;
  tela.idsPagina = pagina.itens.map(a => a.id);
  // Remove da seleção o que não existe mais.
  const existentes = new Set(estado.atendimentos.map(a => a.id));
  tela.selecionados.forEach(id => { if (!existentes.has(id)) tela.selecionados.delete(id); });
  ui.renderTabela(pagina.itens, estado.equipes, tela.ordem, tela.selecionados);
  ui.renderPaginacao(pagina, lista.length);
  ui.renderLote(tela.selecionados, estado.equipes);
}

function atualizarFiltros(estado) {
  ui.preencherSelect($("fStatus"), Object.entries(STATUS), "Todos os status");
  ui.preencherSelect($("fPrioridade"), Object.entries(PRIORIDADES).map(([k, p]) => [k, p.nome]), "Todas as prioridades");
  ui.preencherSelect($("fEquipe"), estado.equipes.map(e => [e.id, e.nome]), "Todas as equipes");
}

// ---------- Navegação ----------

function irPara() {
  const rota = location.hash.replace("#/", "");
  tela.rota = ROTAS.includes(rota) ? rota : "dashboard";
  document.querySelectorAll("[data-view]").forEach(s => { s.hidden = s.dataset.view !== tela.rota; });
  document.querySelectorAll("[data-rota]").forEach(a => {
    const ativo = a.dataset.rota === tela.rota;
    a.classList.toggle("ativo", ativo);
    ativo ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
  fecharMenuCelular();
  render();
}

// ---------- Menu lateral ----------

function alternarLateral() {
  if (celular()) {
    const aberto = document.body.classList.toggle("menu-aberto");
    $("veu").hidden = !aberto;
    return;
  }
  const recolhido = document.documentElement.dataset.menu === "recolhido";
  if (recolhido) delete document.documentElement.dataset.menu;
  else document.documentElement.dataset.menu = "recolhido";
  try { localStorage.setItem("menu-recolhido", recolhido ? "0" : "1"); } catch {}
  // O gráfico precisa ser redesenhado depois que a largura muda.
  setTimeout(render, 220);
}

function fecharMenuCelular() {
  document.body.classList.remove("menu-aberto");
  $("veu").hidden = true;
}

// ---------- Formulário de atendimento ----------

function abrirFormulario(atendimento = null) {
  const form = $("formAtendimento");
  ui.preencherFormulario(form, atendimento, store.obterEstado());
  form.dataset.confirmado = "";
  form.querySelector("[type=submit]").textContent = "Salvar";
  fecharMenuCelular();
  $("modalForm").showModal();
  form.cliente.focus();
}

function salvarFormulario(evento) {
  evento.preventDefault();
  const form = evento.target;
  const dados = Object.fromEntries(new FormData(form));
  const existente = dados.id ? store.buscarAtendimento(dados.id) : null;
  const estado = store.obterEstado();

  const candidato = { ...existente, ...dados, status: existente?.status ?? (dados.data ? "agendado" : "pendente") };
  if (!existente) delete candidato.id;
  const { valido, erros, avisos } = validar(candidato, estado);

  if (!valido) {
    ui.mostrarMensagens(erros, avisos);
    return;
  }
  // Se houver avisos, pede um segundo clique para confirmar.
  if (avisos.length && form.dataset.confirmado !== "1") {
    ui.mostrarMensagens([], avisos);
    form.dataset.confirmado = "1";
    form.querySelector("[type=submit]").textContent = "Salvar mesmo assim";
    return;
  }

  if (existente) {
    store.atualizarAtendimento(existente.id, dados);
    ui.toast(`${existente.protocolo} atualizado.`, "ok");
  } else {
    const novo = store.criarAtendimento(dados);
    ui.toast(`${novo.protocolo} criado.`, "ok");
  }
  $("modalForm").close();
}

// ---------- Detalhe ----------

function abrirDetalhe(id) {
  const a = store.buscarAtendimento(id);
  if (!a) return;
  tela.detalheId = id;
  ui.renderDetalhe(a, store.obterEstado().equipes);
  $("modalDetalhe").showModal();
}

async function cliqueDetalhe(evento) {
  const alvo = evento.target.closest("button");
  if (!alvo) return;
  const a = store.buscarAtendimento(tela.detalheId);

  if (alvo.hasAttribute("data-fechar")) $("modalDetalhe").close();
  if (alvo.dataset.mudar) mudarStatus(a.id, alvo.dataset.mudar);
  if (alvo.hasAttribute("data-duplicar")) {
    const copia = store.duplicarAtendimento(a.id);
    $("modalDetalhe").close();
    if (copia) {
      ui.toast(`${copia.protocolo} criado a partir de ${a.protocolo}. Defina a data.`, "ok");
      abrirFormulario(copia);
    }
  }
  if (alvo.hasAttribute("data-editar")) {
    $("modalDetalhe").close();
    abrirFormulario(a);
  }
  if (alvo.hasAttribute("data-excluir")) {
    $("modalDetalhe").close();
    if (await ui.confirmar(`Excluir o atendimento ${a.protocolo}? Essa ação não pode ser desfeita.`)) {
      store.excluirAtendimento(a.id);
      ui.toast(`${a.protocolo} excluído.`);
    }
  }
}

function mudarStatus(id, status) {
  const resultado = store.mudarStatus(id, status);
  if (resultado.ok) ui.toast(`Status alterado para ${STATUS[status]}.`, "ok");
  else ui.toast(resultado.motivo, "erro");
}

// ---------- Kanban (arrastar e soltar) ----------

function configurarKanban() {
  const kanban = $("kanban");
  kanban.addEventListener("dragstart", e => {
    const cartao = e.target.closest(".cartao");
    if (!cartao) return;
    e.dataTransfer.setData("text/plain", cartao.dataset.id);
    cartao.classList.add("arrastando");
  });
  kanban.addEventListener("dragend", e => e.target.closest(".cartao")?.classList.remove("arrastando"));
  kanban.addEventListener("dragover", e => {
    const coluna = e.target.closest(".coluna");
    if (!coluna) return;
    e.preventDefault();
    kanban.querySelectorAll(".coluna").forEach(c => c.classList.toggle("alvo", c === coluna));
  });
  kanban.addEventListener("dragleave", e => {
    if (!kanban.contains(e.relatedTarget)) kanban.querySelectorAll(".coluna").forEach(c => c.classList.remove("alvo"));
  });
  kanban.addEventListener("drop", e => {
    e.preventDefault();
    kanban.querySelectorAll(".coluna").forEach(c => c.classList.remove("alvo"));
    const coluna = e.target.closest(".coluna");
    const id = e.dataTransfer.getData("text/plain");
    const a = store.buscarAtendimento(id);
    if (coluna && a && a.status !== coluna.dataset.status) mudarStatus(id, coluna.dataset.status);
  });
  kanban.addEventListener("click", e => {
    const cartao = e.target.closest(".cartao");
    if (cartao) abrirDetalhe(cartao.dataset.id);
  });
}

// ---------- Equipes ----------

function configurarEquipes() {
  const form = $("formEquipe");
  form.addEventListener("submit", e => {
    e.preventDefault();
    const dados = Object.fromEntries(new FormData(form));
    store.salvarEquipe(dados);
    ui.toast(dados.id ? "Equipe atualizada." : "Equipe cadastrada.", "ok");
    form.reset();
  });
  form.addEventListener("reset", () => {
    form.id.value = "";
    $("tituloFormEquipe").textContent = "Nova equipe";
  });
  $("listaEquipes").addEventListener("click", async e => {
    const editar = e.target.dataset.editarEquipe;
    const excluir = e.target.dataset.excluirEquipe;
    if (editar) {
      const eq = store.buscarEquipe(editar);
      form.id.value = eq.id;
      form.nome.value = eq.nome;
      form.capacidadeDia.value = eq.capacidadeDia;
      $("tituloFormEquipe").textContent = `Editar ${eq.nome}`;
      form.nome.focus();
    }
    if (excluir) {
      const eq = store.buscarEquipe(excluir);
      if (!(await ui.confirmar(`Excluir a ${eq.nome}?`))) return;
      const r = store.excluirEquipe(excluir);
      ui.toast(r.ok ? "Equipe excluída." : r.motivo, r.ok ? "info" : "erro");
    }
  });
}

// ---------- Ações de dados (menu lateral e menu "Mais") ----------

function baixar(nome, conteudo, tipo) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  link.download = nome;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function acaoMenu(acao) {
  const estado = store.obterEstado();
  fecharMenuCelular();
  if (acao === "exemplo") {
    store.gerarExemplo();
    ui.toast("Dados de exemplo carregados.", "ok");
  }
  if (acao === "csv") {
    const equipes = Object.fromEntries(estado.equipes.map(e => [e.id, e.nome]));
    const linhas = [["Protocolo", "Cliente", "Serviço", "Prioridade", "Data", "Hora", "Equipe", "Status", "SLA", "Criado em", "Concluído em"]];
    doMes(estado.atendimentos, tela.mes).forEach(a => linhas.push([
      a.protocolo, a.cliente, a.servico, PRIORIDADES[a.prioridade].nome, ui.formatarData(a.data), a.hora,
      equipes[a.equipeId] || "", STATUS[statusReal(a)], situacaoSla(a),
      new Date(a.criadoEm).toLocaleString("pt-BR"), a.concluidoEm ? new Date(a.concluidoEm).toLocaleString("pt-BR") : ""
    ]));
    baixar(`atendimentos-${tela.mes}.csv`, paraCsv(linhas), "text/csv;charset=utf-8");
  }
  if (acao === "backup") baixar(`backup-painel-${dataISO()}.json`, store.exportarJson(), "application/json");
  if (acao === "importar") $("inputImportar").click();
  if (acao === "limpar" && await ui.confirmar("Apagar todos os atendimentos e equipes? Faça um backup antes, se precisar.")) {
    store.limparTudo();
    ui.toast("Dados apagados.");
  }
}

function configurarMenu() {
  const botao = $("btnMais");
  const menu = $("menuMais");
  const fechar = () => { menu.hidden = true; botao.setAttribute("aria-expanded", "false"); };
  botao.addEventListener("click", e => {
    e.stopPropagation();
    $("menuAvisos").hidden = true;
    menu.hidden = !menu.hidden;
    botao.setAttribute("aria-expanded", String(!menu.hidden));
  });
  menu.addEventListener("click", e => {
    const acao = e.target.closest("[data-acao]")?.dataset.acao;
    if (acao) { fechar(); acaoMenu(acao); }
  });
  document.addEventListener("click", fechar);
  document.addEventListener("keydown", e => { if (e.key === "Escape") fechar(); });

  $("menuDados").addEventListener("click", e => {
    const acao = e.target.closest("[data-acao]")?.dataset.acao;
    if (acao) acaoMenu(acao);
  });

  $("inputImportar").addEventListener("change", async e => {
    const arquivo = e.target.files[0];
    e.target.value = "";
    if (!arquivo) return;
    if (!(await ui.confirmar("Restaurar o backup vai substituir todos os dados atuais. Continuar?"))) return;
    try {
      store.importarJson(await arquivo.text());
      ui.toast("Backup restaurado.", "ok");
    } catch (erro) {
      ui.toast(erro.message || "Não foi possível ler o arquivo.", "erro");
    }
  });
}

// ---------- Seleção e ações em lote ----------

function configurarLote() {
  $("tabelaCorpo").addEventListener("change", e => {
    const id = e.target.dataset.selecionar;
    if (!id) return;
    e.target.checked ? tela.selecionados.add(id) : tela.selecionados.delete(id);
    render();
  });
  $("checkTodos").addEventListener("change", e => {
    tela.idsPagina.forEach(id => (e.target.checked ? tela.selecionados.add(id) : tela.selecionados.delete(id)));
    render();
  });
  $("btnLoteLimpar").addEventListener("click", () => { tela.selecionados.clear(); render(); });
  $("btnLoteEquipe").addEventListener("click", () => {
    const equipeId = $("loteEquipe").value;
    const n = store.atribuirEquipeEmLote([...tela.selecionados], equipeId);
    ui.toast(n ? `Equipe atualizada em ${n} atendimento(s).` : "Nenhum atendimento em aberto para alterar.", n ? "ok" : "info");
    tela.selecionados.clear();
    render();
  });
  $("btnLoteExcluir").addEventListener("click", async () => {
    const qtd = tela.selecionados.size;
    if (!(await ui.confirmar(`Excluir ${qtd} atendimento(s) selecionado(s)? Essa ação não pode ser desfeita.`))) return;
    const n = store.excluirEmLote([...tela.selecionados]);
    tela.selecionados.clear();
    ui.toast(`${n} atendimento(s) excluído(s).`);
  });
}

// ---------- Agenda ----------

function configurarAgenda() {
  $("agendaAnterior").addEventListener("click", () => { tela.agendaMes = mesAnterior(tela.agendaMes); render(); });
  $("agendaProximo").addEventListener("click", () => { tela.agendaMes = mesSeguinte(tela.agendaMes); render(); });
  $("agendaHoje").addEventListener("click", () => { tela.agendaMes = dataISO().slice(0, 7); render(); });
  $("calendario").addEventListener("click", e => {
    const item = e.target.closest(".cal-item");
    if (item) return abrirDetalhe(item.dataset.id);
    const dia = e.target.closest("[data-dia]")?.dataset.dia;
    if (dia) abrirFormulario({ data: dia, prioridade: "media" });
  });
}

// ---------- Clientes ----------

function configurarClientes() {
  const form = $("formCliente");
  form.addEventListener("submit", e => {
    e.preventDefault();
    const dados = Object.fromEntries(new FormData(form));
    const { valido, erros } = validarCliente(dados, store.obterEstado().clientes);
    if (!valido) return ui.mensagensCliente(erros);
    store.salvarCliente(dados);
    ui.toast(dados.id ? "Cliente atualizado." : "Cliente cadastrado.", "ok");
    ui.preencherCliente(form, null);
  });
  form.addEventListener("reset", e => {
    e.preventDefault();
    ui.preencherCliente(form, null);
  });
  $("buscaCliente").addEventListener("input", render);
  $("tabelaClientes").addEventListener("click", async e => {
    const botao = e.target.closest("button");
    if (!botao) return;
    const { verCliente, editarCliente, excluirCliente } = botao.dataset;
    if (verCliente) {
      $("fBusca").value = verCliente;
      $("buscaGlobal").value = verCliente;
      tela.pagina = 1;
      location.hash = "#/atendimentos";
    }
    if (editarCliente) {
      ui.preencherCliente(form, store.buscarCliente(editarCliente));
      form.nome.focus();
    }
    if (excluirCliente) {
      const c = store.buscarCliente(excluirCliente);
      if (!(await ui.confirmar(`Excluir o cliente ${c.nome}?`))) return;
      const r = store.excluirCliente(excluirCliente);
      ui.toast(r.ok ? "Cliente excluído." : r.motivo, r.ok ? "info" : "erro");
    }
  });
}

// ---------- Relatórios ----------

function configurarRelatorios() {
  $("mesRelatorio").addEventListener("change", e => {
    tela.mes = e.target.value || tela.mes;
    $("filtroMes").value = tela.mes;
    render();
  });
  $("btnRelatorioCsv").addEventListener("click", () => {
    const r = ui.renderRelatorios(store.obterEstado(), tela.mes);
    const linhas = [["Equipe", "Atendimentos", "Concluídos", "% no SLA", "Tempo médio (h)"]];
    r.desempenho.forEach(d => linhas.push([d.nome, d.total, d.concluidos, Math.round(d.percentualSla * 100), d.tempoMedioHoras.toFixed(1)]));
    linhas.push([], ["Prioridade", "Atendimentos", "Concluídos", "% no SLA"]);
    r.sla.forEach(s => linhas.push([PRIORIDADES[s.prioridade].nome, s.total, s.concluidos, Math.round(s.percentualSla * 100)]));
    linhas.push([], ["Serviço", "Atendimentos"]);
    r.servicos.forEach(s => linhas.push([s.nome, s.total]));
    baixar(`relatorio-${tela.mes}.csv`, paraCsv(linhas), "text/csv;charset=utf-8");
  });
}

// ---------- Pontos de atenção (sino e dashboard) ----------

function abrirAlerta(li) {
  const rota = li?.dataset.rotaAlerta;
  if (!rota) return;
  $("menuAvisos").hidden = true;
  if (rota === "atendimentos") {
    $("fStatus").value = li.dataset.statusAlerta || "";
    tela.pagina = 1;
  }
  if (location.hash === `#/${rota}`) render();
  else location.hash = `#/${rota}`;
}

function configurarAvisos() {
  const botao = $("btnAvisos");
  const menu = $("menuAvisos");
  botao.addEventListener("click", e => {
    e.stopPropagation();
    $("menuMais").hidden = true;
    menu.hidden = !menu.hidden;
    botao.setAttribute("aria-expanded", String(!menu.hidden));
  });
  menu.addEventListener("click", e => { e.stopPropagation(); abrirAlerta(e.target.closest("li")); });
  document.addEventListener("click", () => { menu.hidden = true; botao.setAttribute("aria-expanded", "false"); });
  $("alertas").addEventListener("click", e => abrirAlerta(e.target.closest("li")));
}

// ---------- Busca da barra superior ----------

function configurarBusca() {
  const global = $("buscaGlobal");
  global.addEventListener("input", () => {
    $("fBusca").value = global.value;
    tela.pagina = 1;
    if (tela.rota !== "atendimentos") location.hash = "#/atendimentos";
    else render();
  });
  $("fBusca").addEventListener("input", () => { global.value = $("fBusca").value; });
}

// ---------- Tema ----------

function alternarTema() {
  const novo = document.documentElement.dataset.tema === "escuro" ? "claro" : "escuro";
  document.documentElement.dataset.tema = novo;
  try { localStorage.setItem("tema", novo); } catch {}
  atualizarBotaoTema();
  render();
}

function atualizarBotaoTema() {
  const escuro = document.documentElement.dataset.tema === "escuro";
  $("btnTema").querySelector("use").setAttribute("href", escuro ? "#i-sol" : "#i-lua");
}

// ---------- Início ----------

function iniciar() {
  $("filtroMes").value = tela.mes;
  $("mesRelatorio").value = tela.mes;
  $("filtroMes").addEventListener("change", e => {
    tela.mes = e.target.value || tela.mes;
    $("mesRelatorio").value = tela.mes;
    render();
  });

  $("periodo").addEventListener("click", e => {
    const botao = e.target.closest("[data-periodo]");
    if (!botao) return;
    tela.periodo = botao.dataset.periodo;
    $("periodo").querySelectorAll("button").forEach(b => b.classList.toggle("ativo", b === botao));
    render();
  });

  $("btnNovo").addEventListener("click", () => abrirFormulario());
  $("btnTema").addEventListener("click", alternarTema);
  $("btnLateral").addEventListener("click", alternarLateral);
  $("veu").addEventListener("click", fecharMenuCelular);
  $("formAtendimento").addEventListener("submit", salvarFormulario);
  $("formAtendimento").addEventListener("input", e => {
    e.currentTarget.dataset.confirmado = "";
    e.currentTarget.querySelector("[type=submit]").textContent = "Salvar";
  });
  $("modalDetalhe").addEventListener("click", cliqueDetalhe);
  $("modalDetalhe").addEventListener("submit", e => {
    if (e.target.id !== "formNota") return;
    e.preventDefault();
    if (store.adicionarNota(tela.detalheId, e.target.nota.value)) ui.toast("Anotação registrada.", "ok");
  });
  document.querySelectorAll("dialog").forEach(d => d.addEventListener("click", e => {
    if (e.target.closest("[data-fechar]")) d.close();
    if (e.target === d) d.close(); // clique fora da caixa
  }));

  ["fBusca", "fStatus", "fPrioridade", "fEquipe"].forEach(id =>
    $(id).addEventListener("input", () => { tela.pagina = 1; render(); })
  );
  document.querySelector("[data-view=atendimentos] thead").addEventListener("click", e => {
    const campo = e.target.closest("th[data-campo]")?.dataset.campo;
    if (!campo) return;
    tela.ordem = { campo, direcao: tela.ordem.campo === campo && tela.ordem.direcao === "asc" ? "desc" : "asc" };
    render();
  });
  $("tabelaCorpo").addEventListener("click", e => {
    if (e.target.closest(".col-check")) return;
    const linha = e.target.closest("tr[data-id]");
    if (linha) abrirDetalhe(linha.dataset.id);
  });
  $("tabelaCorpo").addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.dataset.id) abrirDetalhe(e.target.dataset.id);
  });
  $("paginacao").addEventListener("click", e => {
    const p = e.target.closest("[data-pagina]")?.dataset.pagina;
    if (p) { tela.pagina = Number(p); render(); }
  });

  document.addEventListener("keydown", e => {
    const digitando = e.target.closest("input, textarea, select") || document.querySelector("dialog[open]");
    if (digitando || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.toLowerCase() === "n") {
      e.preventDefault();
      abrirFormulario();
    }
    if (e.key === "/") {
      e.preventDefault();
      $("buscaGlobal").focus();
    }
  });

  atualizarBotaoTema();
  configurarKanban();
  configurarEquipes();
  configurarMenu();
  configurarBusca();
  configurarLote();
  configurarAgenda();
  configurarClientes();
  configurarRelatorios();
  configurarAvisos();

  store.assinar(render);
  window.addEventListener("hashchange", irPara);
  let espera;
  window.addEventListener("resize", () => {
    clearTimeout(espera);
    espera = setTimeout(() => {
      if (!celular()) fecharMenuCelular();
      if (tela.rota === "dashboard") render();
    }, 120);
  });
  setInterval(render, 60 * 1000); // mantém o SLA atualizado com o passar do tempo

  irPara();
}

iniciar();
