// Regras de negócio puras (sem acesso ao DOM).
// Por não dependerem da página, podem ser testadas com `npm test`.

export const STATUS = {
  "pendente": "Falta agendar",
  "sem-equipe": "Sem equipe",
  "agendado": "Agendado",
  "em-andamento": "Em andamento",
  "concluido": "Concluído",
  "cancelado": "Cancelado"
};

export const PRIORIDADES = {
  "urgente": { nome: "Urgente", slaHoras: 4, peso: 4 },
  "alta": { nome: "Alta", slaHoras: 24, peso: 3 },
  "media": { nome: "Média", slaHoras: 48, peso: 2 },
  "baixa": { nome: "Baixa", slaHoras: 72, peso: 1 }
};

// Para quais status cada status pode ir.
export const TRANSICOES = {
  "pendente": ["agendado", "cancelado"],
  "agendado": ["em-andamento", "pendente", "cancelado"],
  "em-andamento": ["concluido", "agendado"],
  "concluido": [],
  "cancelado": ["pendente"]
};

const HORA_MS = 60 * 60 * 1000;

// ---------- Datas ----------

export function dataISO(data = new Date()) {
  const d = new Date(data);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

export function mesAnterior(mes) {
  const [ano, m] = mes.split("-").map(Number);
  const d = new Date(ano, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function diasNoMes(mes) {
  const [ano, m] = mes.split("-").map(Number);
  return new Date(ano, m, 0).getDate();
}

// ---------- Status e prazos ----------

export function statusReal(a) {
  if (a.status === "agendado" && !a.equipeId) return "sem-equipe";
  return a.status;
}

export function podeMudar(de, para) {
  return (TRANSICOES[de] || []).includes(para);
}

export function prazoSla(a) {
  const horas = PRIORIDADES[a.prioridade]?.slaHoras ?? 48;
  return new Date(new Date(a.criadoEm).getTime() + horas * HORA_MS);
}

export function situacaoSla(a, agora = new Date()) {
  if (a.status === "cancelado") return "n/a";
  const prazo = prazoSla(a);
  if (a.status === "concluido") {
    return new Date(a.concluidoEm) <= prazo ? "cumprido" : "violado";
  }
  const restante = prazo - agora;
  if (restante < 0) return "estourado";
  if (restante < 0.25 * (PRIORIDADES[a.prioridade]?.slaHoras ?? 48) * HORA_MS) return "em-risco";
  return "no-prazo";
}

export function estaAtrasado(a, hoje = dataISO()) {
  return ["agendado", "em-andamento"].includes(a.status) && !!a.data && a.data < hoje;
}

// ---------- Indicadores ----------

export function doMes(atendimentos, mes) {
  return atendimentos.filter(a => (a.data || a.criadoEm.slice(0, 10)).startsWith(mes));
}

export function calcularKpis(lista, agora = new Date()) {
  const porStatus = Object.fromEntries(Object.keys(STATUS).map(s => [s, 0]));
  lista.forEach(a => porStatus[statusReal(a)]++);

  const validos = lista.filter(a => a.status !== "cancelado");
  const concluidos = lista.filter(a => a.status === "concluido");
  const noSla = concluidos.filter(a => situacaoSla(a, agora) === "cumprido").length;
  const horasConclusao = concluidos.map(a => (new Date(a.concluidoEm) - new Date(a.criadoEm)) / HORA_MS);

  return {
    total: lista.length,
    porStatus,
    abertos: validos.length - concluidos.length,
    taxaConclusao: validos.length ? concluidos.length / validos.length : 0,
    percentualSla: concluidos.length ? noSla / concluidos.length : 0,
    tempoMedioHoras: horasConclusao.length
      ? horasConclusao.reduce((s, h) => s + h, 0) / horasConclusao.length
      : 0,
    slaEstourados: lista.filter(a => situacaoSla(a, agora) === "estourado").length
  };
}

export function variacao(atual, anterior) {
  if (!anterior) return atual ? 1 : 0;
  return (atual - anterior) / anterior;
}

export function contagemPorDia(lista, mes) {
  const dias = Array(diasNoMes(mes)).fill(0);
  lista.forEach(a => {
    if (a.data?.startsWith(mes)) dias[Number(a.data.slice(8, 10)) - 1]++;
  });
  return dias;
}

export function ranking(lista, campo, limite = 5) {
  const mapa = new Map();
  lista.forEach(a => mapa.set(a[campo], (mapa.get(a[campo]) || 0) + 1));
  return [...mapa.entries()]
    .map(([nome, total]) => ({ nome, total }))
    .sort((x, y) => y.total - x.total || String(x.nome).localeCompare(String(y.nome)))
    .slice(0, limite);
}

// ---------- Equipes ----------

export function ocupacao(atendimentos, equipe, data) {
  const usados = atendimentos.filter(a =>
    a.equipeId === equipe.id && a.data === data && ["agendado", "em-andamento"].includes(a.status)
  ).length;
  return { usados, capacidade: equipe.capacidadeDia, livre: equipe.capacidadeDia - usados };
}

// ---------- Validação ----------

export function validar(a, { atendimentos = [], equipes = [], hoje = dataISO() } = {}) {
  const erros = [];
  const avisos = [];

  if (!a.cliente?.trim()) erros.push("Informe o cliente.");
  if (!a.servico?.trim()) erros.push("Informe o serviço.");
  if (!PRIORIDADES[a.prioridade]) erros.push("Prioridade inválida.");
  if (a.status !== "pendente" && !a.data) erros.push("Atendimentos agendados precisam de data.");
  if (a.data && a.data < hoje && ["pendente", "agendado"].includes(a.status) && !a.id) {
    avisos.push("A data escolhida já passou.");
  }

  const equipe = equipes.find(e => e.id === a.equipeId);
  if (equipe && a.data) {
    const outros = atendimentos.filter(x => x.id !== a.id);
    const { livre } = ocupacao(outros, equipe, a.data);
    if (livre <= 0) avisos.push(`${equipe.nome} já está com a capacidade cheia nesse dia.`);
  }

  return { valido: erros.length === 0, erros, avisos };
}

// ---------- Ordenação e filtros ----------

export function filtrar(lista, { busca = "", status = "", prioridade = "", equipeId = "" } = {}) {
  const termo = busca.trim().toLowerCase();
  return lista.filter(a =>
    (!status || statusReal(a) === status) &&
    (!prioridade || a.prioridade === prioridade) &&
    (!equipeId || a.equipeId === equipeId) &&
    (!termo || `${a.protocolo} ${a.cliente} ${a.servico}`.toLowerCase().includes(termo))
  );
}

export function ordenar(lista, campo, direcao = "asc") {
  const fator = direcao === "asc" ? 1 : -1;
  const valor = a => {
    if (campo === "prioridade") return PRIORIDADES[a.prioridade]?.peso ?? 0;
    if (campo === "data") return `${a.data || "9999"}${a.hora || ""}`;
    if (campo === "status") return STATUS[statusReal(a)];
    return String(a[campo] ?? "").toLowerCase();
  };
  return [...lista].sort((x, y) => (valor(x) > valor(y) ? 1 : valor(x) < valor(y) ? -1 : 0) * fator);
}

export function paginar(lista, pagina, porPagina = 10) {
  const totalPaginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const atual = Math.min(Math.max(1, pagina), totalPaginas);
  return {
    itens: lista.slice((atual - 1) * porPagina, atual * porPagina),
    pagina: atual,
    totalPaginas
  };
}

// ---------- CSV ----------

export function paraCsv(linhas) {
  const celula = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return "\ufeff" + linhas.map(l => l.map(celula).join(";")).join("\n");
}

// ---------- Relatórios ----------

const HORA = 60 * 60 * 1000;

function resumoConcluidos(lista, agora) {
  const concluidos = lista.filter(a => a.status === "concluido");
  const noSla = concluidos.filter(a => situacaoSla(a, agora) === "cumprido").length;
  const horas = concluidos.map(a => (new Date(a.concluidoEm) - new Date(a.criadoEm)) / HORA);
  return {
    total: lista.length,
    concluidos: concluidos.length,
    percentualSla: concluidos.length ? noSla / concluidos.length : 0,
    tempoMedioHoras: horas.length ? horas.reduce((s, h) => s + h, 0) / horas.length : 0
  };
}

// Desempenho de cada equipe (e dos atendimentos sem equipe, se houver).
export function desempenhoPorEquipe(lista, equipes, agora = new Date()) {
  const linhas = equipes.map(e => ({ id: e.id, nome: e.nome, ...resumoConcluidos(lista.filter(a => a.equipeId === e.id), agora) }));
  const semEquipe = lista.filter(a => !equipes.some(e => e.id === a.equipeId));
  if (semEquipe.length) linhas.push({ id: "", nome: "Sem equipe", ...resumoConcluidos(semEquipe, agora) });
  return linhas;
}

// Percentual de concluídos dentro do SLA em cada prioridade.
export function slaPorPrioridade(lista, agora = new Date()) {
  return Object.keys(PRIORIDADES).map(p => ({ prioridade: p, ...resumoConcluidos(lista.filter(a => a.prioridade === p), agora) }));
}

// Quantidade de atendimentos por dia da semana (0 = domingo).
export function contagemPorDiaSemana(lista) {
  const dias = Array(7).fill(0);
  lista.forEach(a => {
    if (!a.data) return;
    const [ano, mes, dia] = a.data.split("-").map(Number);
    dias[new Date(ano, mes - 1, dia).getDay()]++;
  });
  return dias;
}

// ---------- Agenda ----------

// Datas que aparecem no calendário do mês, em semanas completas de segunda a domingo.
export function diasDoCalendario(mes) {
  const [ano, m] = mes.split("-").map(Number);
  const primeiro = new Date(ano, m - 1, 1);
  const recuo = (primeiro.getDay() + 6) % 7; // segunda = 0
  const inicio = new Date(ano, m - 1, 1 - recuo);
  const total = Math.ceil((recuo + diasNoMes(mes)) / 7) * 7;
  return Array.from({ length: total }, (_, i) => dataISO(new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i, 12)));
}

export function mesSeguinte(mes) {
  const [ano, m] = mes.split("-").map(Number);
  const d = new Date(ano, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// ---------- Clientes ----------

export function resumoCliente(atendimentos, nome) {
  const doCliente = atendimentos.filter(a => a.cliente === nome);
  const abertos = doCliente.filter(a => ["pendente", "agendado", "em-andamento"].includes(a.status)).length;
  const datas = doCliente.map(a => a.data).filter(Boolean).sort();
  return { total: doCliente.length, abertos, ultimo: datas.at(-1) || "" };
}

export function validarCliente(c, clientes = []) {
  const erros = [];
  const nome = c.nome?.trim() || "";
  if (!nome) erros.push("Informe o nome do cliente.");
  if (nome && clientes.some(x => x.id !== c.id && x.nome.toLowerCase() === nome.toLowerCase())) {
    erros.push("Já existe um cliente com esse nome.");
  }
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) erros.push("E-mail inválido.");
  const digitos = (c.telefone || "").replace(/\D/g, "");
  if (c.telefone && (digitos.length < 10 || digitos.length > 11)) erros.push("Telefone deve ter DDD e 8 ou 9 dígitos.");
  return { valido: erros.length === 0, erros };
}

export function formatarTelefone(valor = "") {
  const d = valor.replace(/\D/g, "").slice(0, 11);
  if (d.length < 10) return valor.trim();
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
}
