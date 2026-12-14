# Guia do Administrador

O administrador é o papel com **acesso completo**: vê e edita todos os dados da escola e gerencia toda a estrutura escolar, incluindo as configurações e o registro de auditoria.

## Onde você chega

Após o login, você vai para o **Dashboard** (todas as turmas). No menu no topo aparecem: **Início**, **Notas**, **Médias**, **Status**, **Frequência** e **Admin**.

![Dashboard do coordenador/administrador](/docs/screenshots/07-dashboard-coordinator.png)

## Painéis de acompanhamento

Idênticos aos do coordenador — mas com acesso a **todas** as turmas e alunos:

- **Notas** — registrar, editar e exportar as notas de qualquer turma/disciplina.
- **Médias** — médias de todos os alunos; ordenar e filtrar.
- **Status** — visão geral, por turma, de quem está em recuperação ou reprovado (com exportação em **xlsx**).
- **Frequência** — registrar, editar, excluir e exportar.

## Console administrativo

Acesse pelo link **Admin**. O administrador vê **todas** as abas:

- **Anos** — anos letivos (CRUD).
- **Bimestres** — bimestres (CRUD).
- **Turmas** — turmas e detalhes.
- **Disciplinas** — disciplinas (CRUD).
- **Professores** — atribuições de professores.
- **Matrículas** — matrículas de alunos.
- **Importar** — importação de SigEduc (.xlsx).
- **Usuários** — gestão de usuários.
- **Configurações** — política da escola (nota mínima de aprovação e fórmula da nota de recuperação).
- **Auditoria** — histórico de todas as alterações (LGPD).

![Console administrativo (administrador)](/docs/screenshots/09-admin-administrator.png)

## Configurações (exclusivo do administrador)

- **Nota mínima de aprovação** — valor de corte para aprovações.
- **Fórmula da nota de recuperação** — média simples ou ponderada (com pesos).

As alterações valem para todas as turmas e ficam registradas na auditoria.

## Auditoria (exclusivo do administrador)

- Histórico de **todas** as alterações no sistema (LGPD), em visão de somente leitura.
- Filtre por entidade e expanda o payload de cada registro.

![Painel de Auditoria](/docs/screenshots/20-admin-auditoria.png)
