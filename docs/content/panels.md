# Painéis do sistema

O Portal Acadêmico tem quatro painéis principais. Todos respeitam o **escopo do papel** do usuário: cada pessoa só vê os dados a que tem acesso (ex.: um professor só vê as turmas que leciona).

## Dashboard

A página inicial mostra uma visão geral das notas e da frequência do escopo do usuário:

- **Professor** — apenas as turmas que leciona.
- **Coordenador** — todas as turmas da escola.
- **Administrador** — todas as turmas da escola.
- **Aluno** — apenas o próprio histórico.

### Indicadores

Seis cartões com números agregados:

| Cartão | Descrição |
|---|---|
| **Turmas** | Turmas acessíveis |
| **Alunos** | Alunos matriculados |
| **Notas** | Registros de nota |
| **Frequência** | Registros de frequência |
| **Aprovação** | Percentual de nota aprovada |
| **Comparecimento** | Percentual de registro presente |

### Gráficos por bimestre

Abaixo dos cartões há dois gráficos de barras:

- **Notas por bimestre** — número de registros de nota por bimestre.
- **Frequência por bimestre** — percentual de alunos presentes por bimestre.

### Atalhos

- **Ver notas** — abre o painel de Notas.
- **Ver frequência** — abre o painel de Frequência.

### Exemplos por papel

**Professor** (escopo da própria turma):

![Dashboard do professor](/docs/screenshots/02-dashboard-professor.png)

**Coordenador** (todas as turmas):

![Dashboard do coordenador](/docs/screenshots/07-dashboard-coordinator.png)

**Aluno** (próprio histórico):

![Dashboard do aluno](/docs/screenshots/21-dashboard-student.png)

## Notas

A página de Notas mostra a grade de notas bimestrais, o exame final e o status de cada aluno.

- **Turma** e **Disciplina** são selecionadas por menus suspensos. O menu de disciplinas só se preenche depois de escolher a turma.
- A grade tem **uma linha por aluno** e uma coluna por bimestre, mais as colunas **Exame final** e **Status**.
- As células de nota são **editáveis inline**: digite o valor (de 0 a 10) e pressione `Enter` ou clique fora (blur) para salvar. O sistema valida o intervalo e mostra uma mensagem de erro para valores inválidos.
- A coluna **Exame final** só é editável quando o aluno tem todas as notas dos bimestres **e** está em recuperação.
- A coluna **Status** mostra o status com um selo: **Aprovado**, **Recuperação**, **Em andamento** ou **Reprovado**.
- A aprovação é definida por **média de 6 por bimestre** (24 pontos); com exame final, exige 25 pontos no total.
- O botão **Exportar (xlsx)** baixa a grade em planilha Excel.

![Painel de Notas](/docs/screenshots/03-grades.png)

![Diálogo de nova nota](/docs/screenshots/04-grades-new-grade-dialog.png)

## Médias

A página de Médias mostra a média de cada aluno em todas as disciplinas da turma, a média geral e o status.

- Selecione o **Ano letivo** e, em seguida, a **Turma**.
- Há um filtro de colunas: marque ou desmarque **Todas as disciplinas** (ou cada disciplina) para controlar quais colunas aparecem.
- As colunas são **ordenáveis**: clique no cabeçalho (ex.: "Média geral" ou "Aluno") para ordenar de A→Z / Z→A ou por valor.
- Cada média de disciplina aparece com uma **cor** conforme o status: verde (aprovado), âmbar (recuperação), vermelho (reprovado) ou cinza (em andamento).
- A coluna **Status** resume o aluno: "Aprovado" se todas as disciplinas forem aprovadas; caso contrário, lista as pendências (ex.: "Recuperação em 2 · Reprovado em 1").

![Painel de Médias](/docs/screenshots/10-averages.png)

## Frequência

A página de Frequência registra e acompanha a frequência dos alunos.

- Filtros: **Turma**, **Bimestre** e **Buscar aluno** (por nome ou e-mail).
- **Novo registro** abre um diálogo para cadastrar a frequência de um aluno (aluno, turma, bimestre, data e presente/ausente).
- **Exportar (xlsx)** baixa os registros em planilha Excel.
- **Status de frequência** — tabela por aluno: dias presentes, total, percentual e situação. As categorias são: **Regular (≥75%)**, **Atenção (<75%)** e **Crítico (<50%)**.
- **Registros de frequência** — lista paginada (10 por página) com **Anterior**/**Próxima**. Cada registro permite **Editar** e **Excluir** (com confirmação).

![Painel de Frequência](/docs/screenshots/06-attendance.png)
