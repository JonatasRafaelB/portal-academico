# Painéis administrativos

O **Console administrativo** (`/admin`) é acessível apenas por **Coordenadores** e **Administradores**. Ele organiza a estrutura da escola em abas: Anos, Bimestres, Turmas, Disciplinas, Professores, Matrículas, Importar, Usuários — e, para administradores apenas, **Configurações** e **Auditoria**.

No topo do console há também o botão **Exportar banco (xlsx)**, que baixa uma visão geral de todas as notas em planilha Excel.

![Console administrativo (coordenador)](/docs/screenshots/08-admin-coordinator.png)

![Console administrativo (administrador)](/docs/screenshots/09-admin-administrator.png)

> **Nota:** as abas **Configurações** e **Auditoria** só aparecem para o papel **Administrador**. Coordenadores veem as demais abas.

## Anos letivos

Gera anos letivos (criar, editar, excluir). Cada ano letivo contém bimestres, turmas e disciplinas.

- Tabela com **Código**, **Nome**, **Início**, **Fim**, **Ativo** (Ativo/Inativo) e **Ações**.
- **Novo ano letivo** abre um diálogo com código (ex.: `2026-2027`), nome, data de início, data de fim e o chaveiro "Ano ativo".
- **Excluir** pede confirmação e só é permitido se não houver bimestres, turmas ou disciplinas associados.

![Painel de Anos letivos](/docs/screenshots/11-admin-ano.png)

## Bimestres

Gera bimestres pertencentes a um ano letivo. Cada bimestre contém avaliações e frequência.

- Tabela com **Código**, **Nome**, **Ano**, **Início**, **Fim** e **Ações**.
- **Novo bimestre** abre um diálogo com código (ex.: `1`), nome, ano letivo (seleção) e datas de início/fim.
- **Excluir** só é permitido se não houver avaliações ou registros de frequência associados.

![Painel de Bimestres](/docs/screenshots/12-admin-bimestre.png)

## Turmas

Gerencia as turmas, que pertencem a um ano letivo e contêm professores, alunos, avaliações e frequência.

- Tabela com **Código**, **Nome**, **Ano**, **Alunos** (contagem de matrículas) e **Ações**.
- **Detalhes** abre a visão da turma: lista as disciplinas atribuídas e o professor de cada uma.
- **Editar** muda código e nome (o ano letivo não pode ser alterado após a criação).
- **Excluir** só é permitido se não houver professores, alunos, avaliações ou frequência associados.

![Painel de Turmas](/docs/screenshots/13-admin-turma.png)

## Disciplinas

Gerencia as disciplinas, que pertencem a um ano letivo e podem ser atribuídas a professores.

- Tabela com **Nome**, **Ano** e **Ações**.
- **Nova disciplina** abre um diálogo com nome (ex.: `Matemática`) e ano letivo.
- **Excluir** avisa que as atribuições e avaliações associadas perderão a referência à disciplina.

![Painel de Disciplinas](/docs/screenshots/14-admin-disciplina.png)

## Professores

Lista os professores (papel `USER`) e permite atribuí-los a turmas, vinculando uma disciplina.

- Tabela com **Professor** (nome e e-mail), **Turmas** (contagem de atribuições) e **Ações**.
- **Detalhes** mostra as turmas atribuídas ao professor e o que permite:
  - **Disciplina** — editar a disciplina da atribuição.
  - **Remover** — remover o professor da turma (com confirmação).
- **Atribuir turma** — escolha a turma e a disciplina (opcional; a disciplina precisa pertencer ao mesmo ano letivo da turma) e clique em **Atribuir**.

![Painel de Professores](/docs/screenshots/15-admin-professor.png)

## Matrículas

Matricula alunos nas turmas.

- Tabela com **Aluno**, **Turma** e **Ações** (Excluir).
- **Nova matrícula** abre um diálogo para escolher o aluno e a turma, e clicar em **Matricular**.
- **Excluir** desmatricula o aluno da turma (com confirmação).

![Painel de Matrículas](/docs/screenshots/16-admin-matricula.png)

## Importar (SigEduc)

Importa um relatório SigEduc de acompanhamento de notas (`.xlsx`) para criar turmas, disciplinas, professores, alunos e as notas dos bimestres.

- Selecione o arquivo Excel (relatório "Acompanhamentos de Notas dos Estudantes" — uma linha por aluno × disciplina, com as notas dos bimestres).
- A opção **Sobrescrever todo o banco** apaga turmas, disciplinas, professores, alunos e notas existentes antes de importar. Se não marcada, os dados são somados ao que já existe.
- Clique em **Importar**. Ao concluir, o painel mostra um resumo com os totais: turmas, disciplinas, professores, alunos, atribuições, matrículas, turmas × disciplinas, notas e linhas lidas.

![Painel de Importar](/docs/screenshots/17-admin-import.png)

## Usuários

Gerencia professores, alunos e administrativos. A exclusão é **lógica**: o usuário fica fora do login, mas os registros históricos permanecem.

- Busca por nome, e-mail ou papel.
- Ordenação: nome (A–Z / Z–A), papel (A–Z / Z–A), mais recente ou mais antigo.
- Tabela com **Nome**, **E-mail**, **Papel**, **Registro** (Ativo/Excluído), **Criado em** e **Ações**.
- **Novo usuário** abre um diálogo com nome, e-mail, papel (Professor, Aluno, Coordenador ou Administrador) e senha (mínimo de 6 caracteres; ao editar, deixe em branco para manter a atual).
- **Excluir** pede confirmação e mantém matrículas, notas e frequências associadas.

![Painel de Usuários](/docs/screenshots/18-admin-usuarios.png)

## Configurações *(administrador)*

Políticas da escola, que valem para todas as turmas e são registradas no histórico de auditoria:

- **Nota mínima de aprovação** — aprovando quando a nota bimestral é maior ou igual a este valor (0 a 10).
- **Fórmula da nota de recuperação** — **Média simples** ou **Média ponderada** (médias das notas do aluno: 4 bimestres + avaliação final). Se ponderada, informe os pesos (até 5, separados por vírgula, um por nota — ex.: `1, 1, 1, 1, 2`).

![Painel de Configurações](/docs/screenshots/19-admin-config.png)

## Auditoria *(administrador)*

Histórico de **todas** as alterações no sistema (LGPD), em visão de somente leitura.

- Filtro por **Entidade** (Notas, Frequência, Usuários, Avaliações, Anos letivos, Bimestres, Turmas, Disciplinas, Atribuições, Matrículas, Configurações).
- Tabela com **Quando**, **Entidade**, **ID**, **Ação** (CREATE/UPDATE/DELETE), **Usuário** e **Payload**.
- Clique no **Payload** para abrir o JSON completo em um diálogo.

![Painel de Auditoria](/docs/screenshots/20-admin-auditoria.png)
