# 📐 Plano de Refatoração do Frontend — Navegação por Cliente, Fase de Obra & Repositório de NFs

**Data:** `03/12/2026`  
**Escopo:** Arquitetura de estado global de contexto e reorganização de navegação (`App.tsx`, `Sidebar.tsx`, `Header.tsx`, `Navigation.tsx`, `NfRepositoryScreen.tsx`, `CockpitScreen.tsx`, `InvoiceIngestionModal.tsx`).  
**Restrição:** Plano arquitetural (nenhum código-fonte funcional alterado nesta etapa).

---

## 1. Diagnóstico do Estado Atual (Fatos Observados no Código)

1. **Ausência de `activeClienteId` como estado de primeira classe (`App.tsx`):**
   - `App.tsx` mantém apenas `activeProject: Projeto | null` e `repoClienteIdFilter: string | null`.
   - O cliente ativo é apenas derivado de `activeProject?.clienteId`, fazendo com que trocar de cliente fora de uma obra não exista como ação global.
2. **Menu lateral (`Sidebar.tsx`) sem troca interativa e com escopo misturado:**
   - **Zona 1 (`Portfólio Global`):** coloca `Repositório de NFs` (`repositorio_nfs`) como item global genérico sem vínculo visível ao cliente selecionado.
   - **Zona 2 (`Área da Obra`):** exibe `activeProject?.nome` e `activeCliente?.nome` como texto estático (`Sidebar.tsx:256-262`), sem dropdown/seletor para trocar de **Cliente** ou **Fase / Obra**.
3. **Cabeçalho (`Header.tsx`) oculta seletores e mistura obras de clientes distintos:**
   - Quando `isGlobalScope` (`cockpit`, `projetos`, `repositorio_nfs`) ou `isCommonScope` (`clientes`, `catalogo`, `fornecedores`, `taxonomia`) é verdadeiro (`Header.tsx:50-55`), o seletor de obra/cliente desaparece e mostra apenas badges estáticas.
   - Dentro da obra (`Header.tsx:142-161`), o `<select>` lista `projects.map(...)` sem filtrar ou agrupar pelo cliente selecionado.
4. **`NfRepositoryScreen.tsx` dessincronizado do contexto global e da ingestão:**
   - Mantém estado próprio `selectedClienteId` (`NfRepositoryScreen.tsx:70`), inicializado apenas quando vazio (`NfRepositoryScreen.tsx:84-88`), ignorando trocas posteriores de `activeClienteId`.
   - O botão `+ Ingerir NF (IA)` abre `InvoiceIngestionModal` preso ao `activeProject`, podendo lançar NFs na obra/cliente errado caso `selectedClienteId !== activeProject.clienteId`.
5. **Navegação Mobile (`Navigation.tsx`):**
   - Exibe `13` abas em lista plana (`Navigation.tsx:43-57`) sem distinção visual entre escopo do **Cliente**, escopo da **Fase/Obra** e **Cadastros Comuns**.

---

## 2. Arquitetura Alvo: Modelo Hierárquico de Contexto (`Cliente → Fase / Obra`)

### 2.1 Contrato de Estado Global (`App.tsx`)

- **Interface adicionada em `App.tsx`:**
  - `activeClienteId: string` (persistido em `storageService`, inicializado por URL/último cliente ou `clientes[0]?.id`).
  - `activeProjectId` (`activeProject: Projeto | null`), sempre filtrado pelas obras de `activeClienteId`.
  - `selectCliente(clienteId: string)`: atualiza `activeClienteId`, seleciona automaticamente a primeira obra ativa desse cliente (ou `null` se o cliente ainda não tiver obras) e sincroniza `repoClienteIdFilter`.
  - `selectObra(obraId: string)`: garante que `activeClienteId` seja alinhado ao `obra.clienteId` e atualiza `activeProject`.
- **Invariantes:**
  1. `activeProject === null || activeProject.clienteId === activeClienteId` (nunca existir obra ativa de um cliente enquanto outro cliente está selecionado no contexto).
  2. `NfRepositoryScreen` recebe `activeClienteId` controlado (ou sincronizado bidirecionalmente via `onSelectCliente(clienteId)`), eliminando divergência entre o cliente do repositório e o cliente ativo do cabeçalho.
  3. `InvoiceIngestionModal` recebe `activeCliente` + `obrasDoCliente` (obras filtradas por `activeClienteId`), permitindo ingerir NFs diretamente no contexto do cliente (inclusive quando o usuário está em `Repositório de NFs`, escolhendo a fase destino ou split no próprio modal).

---

## 3. Redesenho dos 3 Níveis do Menu (`Sidebar.tsx` + `Header.tsx` + `Navigation.tsx`)

### 3.1 Estrutura da `Sidebar.tsx` (4 Blocos Claros)

1. **Seletor Fixo de Contexto no Topo da Sidebar (`Contexto Ativo`):**
   - **Dropdown 1 — Cliente Ativo:** Lista todos os `clientes` (`[ICENV] Igreja Cristã Evangélica Nova Vida`, etc.) + opção `+ Novo Cliente`.
   - **Dropdown 2 — Fase / Obra Ativa (filtrada pelo Cliente):** Lista apenas as obras pertencentes a `activeClienteId` (ex.: `[OBRA-01] 1ª Fase: Banheiro Casa Pastoral`, `[OBRA-02] 2ª Fase: Banheiro Feminino Igreja`) + opção `+ Nova Fase / Obra`.
   - *Efeito:* O usuário enxerga e troca **Cliente** e **Fase de Obra** em 1 clique a partir de qualquer tela, sem sair do contexto atual.

2. **Zona 1 — Portfólio & Escopo do Cliente (`Cliente: <Nome>`):**
   - `Cockpit Geral` (`cockpit`) — Visão consolidada multi-cliente / distribuição Cliente → Projeto → Obras.
   - `Repositório de NFs do Cliente` (`repositorio_nfs`) — Explicitamente rotulado com o nome/sigla do cliente ativo (`NFs · ICENV 2026`), consolidando notas fiscais, splits entre fases, créditos em loja e scan da pasta do cliente.

3. **Zona 2 — Gestão da Fase / Obra Selecionada (`Fase Ativa: [OBRA-XX]`):**
   - Mantém os módulos isolados por `activeProject.id` com estado desabilitado/aviso amigável caso o cliente ainda não tenha nenhuma obra cadastrada:
     - `Visão da Obra` (`dashboard`)
     - `Controles & Dados` (`obra_controles`)
     - `Engenharia & Plantas` (`plantas`)
     - `Planejamento & RDO` (`etapas`)
     - `Canteiro de Campo` (`canteiro`)
     - `Orçamentos (WBS)` (`orcamento`)
     - `Compras da Fase` (`execucao`) *(renomeado de "Compras & NFs" para deixar explícito que mostra apenas o rateio/itens desta fase, diferenciando do "Repositório de NFs do Cliente")*.

4. **Zona 3 — Cadastros Comuns (Sistema):**
   - `Clientes` (`clientes`), `Catálogo de Insumos` (`catalogo`), `Lojas & Fornecedores` (`fornecedores`), `Taxonomia & SINAPI` (`taxonomia`).

### 3.2 `Header.tsx` (Breadcrumb Hierárquico Persistente)

- Substituir as 3 renderizações desconexas (`isGlobalScope` / `isCommonScope` / obra) por um **Breadcrumb único de escopo**:
  - **Em telas de Sistema (`clientes`, `catalogo`, `fornecedores`, `taxonomia`, `cockpit`):** mostra `Sistema / Portfólio` + seletor rápido de Cliente.
  - **Em `Repositório de NFs do Cliente` (`repositorio_nfs`):** mostra `Cliente: [Seletor de Cliente] › Repositório de NFs & Créditos`, permitindo trocar de cliente diretamente no Header e sincronizar imediatamente a lista de NFs, splits e créditos.
  - **Em telas da Fase (`dashboard`, `obra_controles`, `plantas`, `etapas`, `canteiro`, `orcamento`, `execucao`):** mostra `Cliente: [Seletor de Cliente] › Fase: [Seletor de Fases do Cliente] › <Nome da Aba>`, mantendo os controles contextuais à direita (`Edição Ativa`, `Orçar Item`, `Balcão A4`, `CSV`).

### 3.3 `Navigation.tsx` (Mobile PWA)

- Agrupar visualmente ou exibir barra contextual compacta no topo/base separando:
  - **Acesso Rápido Cliente/Fase:** botão/chip no topo mobile exibindo `[Cliente · OBRA-XX]` para troca rápida via drawer/sheet.
  - **Abas Principais:** priorizar `Cockpit`, `Rep. NFs (Cliente)`, `Obra`, `Canteiro`, `Orçamento`, `Compras (Fase)` e menu `+ Mais` para `Controles`, `Engenharia`, `Planej.`, `Clientes`, `Catálogo`, `Lojas`, `SINAPI`.

---

## 4. Ajustes em `NfRepositoryScreen.tsx` & `InvoiceIngestionModal.tsx`

| Componente | Mudança Planejada | Invariante Garantida |
| :--- | :--- | :--- |
| `NfRepositoryScreen.tsx` | Remover estado isolado desconectado; usar `activeClienteId` controlado por props + callback `onChangeCliente(id)` conectado ao estado global de `App.tsx`. | Trocar cliente no Header, Sidebar ou Repositório atualiza todos os 3 lugares simultaneamente. |
| `NfRepositoryScreen.tsx` | Exibir subtítulo dinâmico com o cliente ativo, caminho da pasta (`04. Rep_NFs`) e KPIs estritamente desse cliente. | Zero vazamento de NFs ou créditos entre clientes. |
| `InvoiceIngestionModal.tsx` | Aceitar `activeClienteId` e `obrasCliente` mesmo quando `activeProject` for `null` (ex.: ingestão a partir do Repositório de NFs de um cliente recém-criado com 1+ fases). | NFs lançadas pelo Repositório sempre entram no `cliente_id` correto e permitem escolher fase única ou split. |
| `CockpitScreen.tsx` | Ao clicar em `Repositório de NFs` no card de um cliente, acionar `selectCliente(cliente.id)` antes de navegar para `repositorio_nfs`. | Entrada direta no repositório já filtrada no cliente clicado. |

---

## 5. Plano de Execução em Etapas (Pós-Aprovação)

1. **Etapa 1 — Estado Global & Contexto (`App.tsx`):** introduzir `activeClienteId`, `handleSelectCliente`, `handleSelectProject` sincronizado com cliente, e persistência em `storageService`.
2. **Etapa 2 — `Sidebar.tsx` & `Header.tsx`:** adicionar seletores hierárquicos (`Cliente` + `Fase/Obra filtrada`) no topo da Sidebar e no Breadcrumb do Header; renomear `Repositório de NFs do Cliente` e `Compras da Fase`.
3. **Etapa 3 — `NfRepositoryScreen.tsx` & `InvoiceIngestionModal.tsx`:** tornar `selectedClienteId` controlado pelo contexto global e garantir ingestão/split alinhados ao `activeClienteId`.
4. **Etapa 4 — `Navigation.tsx` (Mobile) & `CockpitScreen.tsx`:** adicionar seletor rápido Cliente/Fase no mobile e sincronizar atalhos do Cockpit.
5. **Etapa 5 — Validação:** executar `tsc && vite build` no container `obras_dev_frontend`, testar troca entre clientes/fases, abertura do `Repositório de NFs do Cliente` e ingestão em lote.
