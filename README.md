# Painel de Atendimentos

![Testes](https://github.com/Isaac-Andrade07/painel-atendimentos/actions/workflows/testes.yml/badge.svg)

Aplicação web para gestão de atendimentos de campo: agendamento, acompanhamento de **SLA**, distribuição entre **equipes** e indicadores de desempenho do mês.

**Acesse online:** https://isaac-andrade07.github.io/painel-atendimentos/

> Para ver o painel com dados, clique em **Dados de exemplo** no menu lateral.

## Telas

![Dashboard no tema claro](capturas/painel.jpg)

| Atendimentos | Agenda |
| --- | --- |
| ![Lista de atendimentos](capturas/atendimentos.jpg) | ![Agenda mensal](capturas/agenda.jpg) |

| Relatórios | Clientes |
| --- | --- |
| ![Relatórios do mês](capturas/relatorios.jpg) | ![Cadastro de clientes](capturas/clientes.jpg) |

| Quadro | Tema escuro |
| --- | --- |
| ![Quadro Kanban](capturas/quadro.jpg) | ![Dashboard no tema escuro](capturas/escuro.jpg) |

<p align="center"><img src="capturas/celular.jpg" alt="Dashboard no celular" width="260"></p>

## O problema

Controlar atendimentos com anotações soltas faz com que agendamentos sejam esquecidos, equipes fiquem sobrecarregadas e prazos estourem sem ninguém perceber. O painel centraliza tudo e mostra, logo na primeira tela, o que precisa de atenção.

## Funcionalidades

**Dashboard**
- Indicadores do mês com comparação ao mês anterior: recebidos, em aberto, taxa de conclusão, % concluído dentro do SLA e tempo médio de conclusão
- Gráfico de área com agendados e concluídos por dia, filtro de período (mês inteiro, 15 ou 7 dias) e valores ao passar o mouse
- Gráfico de rosca por status (os dois gráficos são desenhados em Canvas, sem bibliotecas)
- Pontos de atenção automáticos: SLA estourado ou em risco, atendimentos vencidos, atendimentos do dia sem equipe e equipes acima da capacidade
- Ranking de clientes e ocupação das equipes no dia

**Atendimentos**
- Cadastro e edição em janela modal, com validação e avisos (ex.: equipe já lotada naquele dia)
- Protocolo sequencial (ATD-0001, ATD-0002…)
- Prioridades com SLA próprio: Urgente (4h), Alta (24h), Média (48h) e Baixa (72h)
- Fluxo de status com transições controladas: Falta agendar → Agendado → Em andamento → Concluído (ou Cancelado)
- Histórico completo de cada atendimento (linha do tempo de alterações) com anotações livres
- Duplicar um atendimento para reagendar o mesmo serviço
- Busca, filtros combinados, ordenação por coluna e paginação
- Seleção de vários atendimentos para atribuir equipe ou excluir de uma vez

**Agenda**
- Calendário mensal com os atendimentos de cada dia, coloridos pelo status
- Clique em um dia para agendar direto naquela data

**Clientes**
- Cadastro com responsável, telefone, e-mail e cidade, com validação e telefone formatado
- Quantidade de atendimentos, quantos estão em aberto e data do último atendimento
- Atalho para ver todos os atendimentos do cliente
- Clientes novos digitados no atendimento entram no cadastro automaticamente

**Relatórios**
- Desempenho por equipe: atendimentos, concluídos, % no SLA e tempo médio
- SLA cumprido por prioridade, atendimentos por serviço, por dia da semana e ranking de clientes
- Exportação do relatório em CSV

**Quadro Kanban**
- Cartões arrastáveis entre colunas, respeitando as regras de transição
- Cartões ordenados por prioridade, com a situação do SLA

**Equipes**
- Cadastro de equipes com capacidade diária
- Ocupação do dia e atendimentos em aberto por equipe

**Interface**
- Menu lateral com contador de atendimentos em aberto, que pode ser recolhido (no celular vira um menu deslizante)
- Busca rápida na barra superior
- Aviso na barra superior com os pontos de atenção, que levam direto para a lista filtrada
- Tema claro e escuro, salvos no navegador
- Layout responsivo para computador, tablet e celular

**Outros**
- Exportação do mês em CSV (abre direto no Excel)
- Backup e restauração em JSON
- Migração automática dos dados da versão 1
- Atalhos de teclado: `N` abre um novo atendimento e `/` vai para a busca

## Tecnologias

- **HTML5** (`<dialog>`, Drag and Drop API, ícones SVG, acessibilidade com `aria-*`)
- **CSS3** (variáveis para tema, Grid, Flexbox, `color-mix`, layout responsivo)
- **JavaScript (ES Modules)**, sem frameworks: Canvas API, localStorage, hash routing
- **Node.js test runner** para testes automatizados
- **GitHub Actions** para rodar os testes a cada envio
- **GitHub Pages** para hospedagem

## Arquitetura

O código separa regras de negócio, estado e interface, o que facilita testar e evoluir:

```
index.html → estrutura das telas, menu lateral e modais
css/style.css → visual, tema claro/escuro e responsividade
js/regras.js → regras puras: SLA, status, indicadores, relatórios, agenda, clientes (testáveis)
js/store.js → estado, persistência, clientes, ações em lote, histórico, importação/exportação
js/graficos.js → gráficos em Canvas (área e rosca)
js/ui.js → funções que montam o HTML de cada tela
js/app.js → ponto de entrada: rotas, menu, busca e eventos
tests/regras.test.js → testes automatizados das regras
```

## Como rodar localmente

Por usar ES Modules, o projeto precisa ser aberto por um servidor local (abrir o `index.html` direto não funciona):

```bash
# opção 1: extensão Live Server do VS Code
# opção 2: Python
python -m http.server 8000
# depois acesse http://localhost:8000
```

## Testes

```bash
npm test
```

São 16 testes cobrindo SLA, transições de status, indicadores, capacidade das equipes, validação, filtros, ordenação, paginação, CSV, relatórios por equipe e prioridade, calendário e cadastro de clientes.

## Autor

**Isaac Raphael Oliveira Andrade**
Estudante de Análise e Desenvolvimento de Sistemas
