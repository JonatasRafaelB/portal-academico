# Primeiro acesso

## Assistente de configuração (onboarding)

Na primeira execução, quando o banco de dados está vazio, o portal redireciona automaticamente para um assistente em três etapas: criar o administrador, definir os dados da escola e entrar no sistema. A tela de login também detecta um banco vazio e encaminha para o assistente.

![Tela de login](/docs/screenshots/01-login.png)

### Etapa 1 — Criar o administrador

Defina o nome, o e-mail e a senha do usuário administrador. A senha deve ter pelo menos 6 caracteres e coincidir com a confirmação. Ao clicar em **Criar administrador**, a conta é criada.

### Etapa 2 — Definir os dados da escola

Você pode preencher os dados da escola de duas formas:

#### Importar SigEduc (.xlsx)

Selecione o relatório **"Acompanhamentos de Notas dos Estudantes"** do SigEduc (arquivo `.xlsx`). O arquivo deve conter, no mínimo, as colunas `ID TURMA`, `COMPONENTE CURRICULAR` e `NOME PESSOA`. A importação cria turmas, disciplinas, professores, alunos e as notas dos bimestres automaticamente.

#### Digitar dados básicos

Se você não tem o relatório, pode digitar os dados manualmente:

- **Ano letivo** — código (ex.: `2026`) e nome (ex.: `Ano Letivo 2026`).
- **Turmas** — adicione quantas quiser com o botão **+ Turma** (código e nome, ex.: `1A` / `1º Ano A`).
- **Disciplinas** — adicione com o botão **+ Disciplina** (ex.: `Matemática`).

> Os 4 bimestres são criados automaticamente. Professores, alunos e matrículas podem ser adicionados depois, pelo console administrativo.

É necessário ao menos uma turma e uma disciplina para avançar.

### Etapa 3 — Entrar no sistema

Com a escola configurada, o portal mostra a mensagem **"Escola configurada!"** e um botão **Ir para o login**. Entre com o e-mail e a senha que você criou na etapa 1.

### Tela de login

A partir de agora, o acesso é feito pela tela de login, com e-mail e senha. Em caso de credenciais incorretas, o sistema exibe **"Email ou senha inválidos."**

> **Nota:** o administrador é criado durante o assistente de configuração — não há contas pré-definidas no banco. Os demais usuários (professores, coordenadores e alunos) são criados depois, pelo console administrativo (aba **Usuários**).
