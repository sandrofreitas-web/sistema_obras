# 🧪 Plano de Testes do Frontend v3.1 — Sistema de Obras (ICENV 2026)

## 1. Objetivo e Escopo

Garantir a confiabilidade operacional, a estabilidade visual, o isolamento de dados por `projetoId` e a persistência bidirecional com o PostgreSQL no **Frontend Web Desktop & Mobile PWA** do Sistema de Obras.

### 🎯 Metas de Qualidade:
1. **Arquitetura Multi-Nível (`Cliente → Projeto → Obras`):** Validar criação e edição de clientes, projetos agrupadores e parâmetros de obra no Cockpit e Controles com persistência real no PostgreSQL.
2. **Isolamento Completo por Obra (`projetoId`):** Garantir que pranchas (`BlueprintsScreen`), compras/tetos (`ExecutiveDashboardScreen`) e checklists de canteiro (`MobileCanteiroScreen`) nunca vazem dados da Casa Pastoral para outras obras.
3. **Fidelidade Físico-Financeira:** Apresentação exata dos números do piloto ICENV 2026 (Casa Pastoral `OBRA-01` e Fase 2 `OBRA-02`).
4. **Operação de Balcão (A4 Print-Ready):** Garantir que a lista de compras para cotação presencial seja impressa sem quebras desnecessárias, com fontes nítidas e colunas para preenchimento manual do vendedor.
5. **Ergonomia Mobile Macro:** No celular, a interface deve atuar como painel executivo e captura rápida, sem sobrecarregar o gestor em campo com tabelas complexas.

---

## 2. Ambientes de Teste

| Ambiente | Host / URL | Configuração / Container |
| :--- | :--- | :--- |
| **Local / Dev** | `http://localhost:3080` (API `http://localhost:8080`) | `docker-compose.dev.yml` (`obras_dev_frontend`, `obras_dev_backend`, `obras_dev_db`) |
| **HomeLab (Ubuntu Server)** | `http://192.168.15.176:3080` ou `https://ubuntu-server.tail01de12.ts.net` | `docker-compose.homelab.yml` (`obras_frontend`, `obras_backend`, `obras_db`) |
| **Mobile PWA** | Smartphone via rede local / Tailscale | Chrome Mobile / Safari iOS (Add to Home Screen) |

---

## 3. Matriz de Casos de Teste (Test Suites)

### 📈 Suite 1: Cockpit Executivo & Curva S (Gerencial vs Cliente)
**Componente:** `ExecutiveDashboardScreen.tsx`

| ID | Cenário | Passos de Execução | Resultado Esperado | Status |
| :---: | :--- | :--- | :--- | :---: |
| **TC-01** | **Consolidação de KPIs no Cockpit** | 1. Acessar a aba *Cockpit & Relatórios*.<br/>2. Verificar cards superiores. | Exibir: Teto Aprovado **R$ 53.800,00**, Comprometido **R$ 47.426,20** (88,1%), Mão de Obra Wagner **R$ 32.500,00**, Saldo Livre **R$ 6.373,80** e Semáforo *DENTRO DO TETO* em verde. | [ ] |
| **TC-02** | **Alternância de Visão (Gerencial / Cliente)** | 1. Clicar no botão seletor *Visão do Cliente*.<br/>2. Alternar de volta para *Visão Gerencial*. | Transição suave; modo cliente oculta detalhes contratuais e simplifica a linguagem para prestação de contas. | [ ] |
| **TC-03** | **Curva S das 5 Semanas** | 1. Inspecionar o gráfico de barras da Curva S.<br/>2. Conferir semanas 1 e 2. | Semana 1 deve exibir demolição 100% concluída (R$ 5.006 Zumkeller); Semana 2 marcada como `[ATUAL]` com avanço das NFs de 17-18/10. | [ ] |
| **TC-04** | **Tabela de Faturamentos Reais (17-18/10)** | 1. Rolar até a tabela de notas fiscais.<br/>2. Verificar as 4 linhas de compras. | Listar exatamente: Sodimac (R$ 4.264,41 em 6x), Telhanorte NFC-e (R$ 3.261,79), Telhanorte 005578 (R$ 6.536,46) e Telhanorte 005576 (R$ 863,54). Total R$ 14.926,20. | [ ] |
| **TC-05** | **Cronograma de Parcelamento Futuro** | 1. Inspecionar os 6 cards de parcelamento (Nov/26 a Abr/27). | Card Nov/26 exibe o montante de entrada; Dez/26 a Abr/27 exibem exatamente R$ 710,73 das janelas CRV da Sodimac. | [ ] |
| **TC-06** | **Modal Relatório Cliente PDF** | 1. Clicar no botão *Relatório Cliente PDF*.<br/>2. Verificar modal e clicar em *Imprimir Relatório*. | Abre janela nativa de impressão (`window.print()`) formatada em A4 com cabeçalho da Igreja Cristã Evangélica e balanço auditado. | [ ] |

---

### 🛒 Suite 2: Emissão da Lista de Balcão A4 (Cotação em Loja)
**Componente:** `PrintBalcaoModal.tsx`

| ID | Cenário | Passos de Execução | Resultado Esperado | Status |
| :---: | :--- | :--- | :--- | :---: |
| **TC-07** | **Abertura do Modal de Balcão** | 1. Clicar no botão *Balcão A4* no Header superior ou no Dashboard. | Modal abre exibindo a folha pautada de compras com instruções de balcão. | [ ] |
| **TC-08** | **Filtro por Fornecedor Homologado** | 1. Selecionar filtro *JER Depósito*.<br/>2. Selecionar *Telhanorte*.<br/>3. Selecionar *Sodimac*.<br/>4. Retornar para *Todos*. | A tabela filtra dinamicamente exibindo apenas os insumos correspondentes a cada parceiro comercial. | [ ] |
| **TC-09** | **Verificação de Embalagem e Perda Técnica** | 1. Localizar item *Porcelanato Eliane 90x90*.<br/>2. Localizar item *Argamassa AC-III 20kg*. | Exibir quantidade calculada em caixas/sacos fechados (9 cx = 21,87 m² com margem de +10% e 13 sacos AC-III). | [ ] |
| **TC-10** | **Campos de Preenchimento Manual para Vendedor** | 1. Inspecionar colunas em branco da folha de balcão. | Colunas *Preço Praticado (R$)*, *Marca/SKU Disponível* e *Visto do Vendedor* presentes com linhas pautadas para anotação a caneta. | [ ] |
| **TC-11** | **Disparo de Impressão `@media print`** | 1. Clicar em *Imprimir Lista A4*.<br/>2. Visualizar preview de impressão do navegador. | Layout ajustado para 100% largura de página, sem botões de interface, cabeçalho limpo em preto/branco com alto contraste. | [ ] |

---

### 📐 Suite 3: Gestão e Versionamento de Plantas (Isolada por `projetoId`)
**Componente:** `BlueprintsScreen.tsx`

| ID | Cenário | Passos de Execução | Resultado Esperado | Status |
| :---: | :--- | :--- | :--- | :---: |
| **TC-12** | **Carregamento via API por Obra** | 1. Selecionar `OBRA-01` (Casa Pastoral) e acessar *Engenharia*.<br/>2. Alternar para `OBRA-02`. | Em `OBRA-01`, listar `ARQ-01` carregada de `/api/v2/projetos/proj-icenv-pastoral/plantas`. Em `OBRA-02` (sem plantas), exibir estado vazio isolado sem vazar `ARQ-01`. | [ ] |
| **TC-13** | **Histórico de Revisões e Metadados** | 1. Clicar no card da prancha `ARQ-01`.<br/>2. Alternar entre `R01` e `R00` no seletor de revisão. | Exibir data, autor, aprovador, notas de alteração e quadro de áreas vindos do PostgreSQL. | [ ] |
| **TC-14** | **Cadastro de Nova Prancha e Nova Revisão** | 1. Clicar em *Nova Prancha* em uma obra e salvar.<br/>2. Clicar em *+ Subir Nova Revisão* e homologar `R01`.<br/>3. Recarregar a página (`F5`). | Prancha e revisão persistidas no PostgreSQL (`POST /projetos/{id}/plantas` e `POST /plantas/{id}/versoes`) e mantidas após recarregamento. | [ ] |

---

### 💰 Suite 4: Orçamento Analítico (WBS / EAP) e Catálogo
**Componentes:** `BudgetScreen.tsx`, `CatalogScreen.tsx`, `Header.tsx`

| ID | Cenário | Passos de Execução | Resultado Esperado | Status |
| :---: | :--- | :--- | :--- | :---: |
| **TC-15** | **Alternância de Cenários** | 1. Acessar a aba *Orçamento (WBS)*.<br/>2. Alternar entre cenários *Econômico*, *Standard* e *Premium*. | Totais recalculados instantaneamente de acordo com os acabamentos de cada cenário. | [ ] |
| **TC-16** | **Trava de Segurança (Edição vs Leitura)** | 1. No Header, alternar o botão *Edição Habilitada* para *Visualização*.<br/>2. Tentar alterar quantitativos na tabela WBS. | Inputs tornam-se somente leitura, prevenindo edições acidentais durante vistorias. | [ ] |
| **TC-17** | **Consulta do Catálogo e Histórico de Preços** | 1. Acessar a aba *Catálogo de Insumos*.<br/>2. Buscar por "Eliane" ou "Tigre".<br/>3. Clicar em um insumo. | Modal de detalhe exibe especificações, fator de embalagem e comparativo de preços entre lojas cadastradas. | [ ] |

---

### 📱 Suite 5: Ergonomia Mobile & PWA
**Componente:** `Navigation.tsx`, `App.tsx`

| ID | Cenário | Passos de Execução | Resultado Esperado | Status |
| :---: | :--- | :--- | :--- | :---: |
| **TC-18** | **Comportamento Responsivo (< 768px)** | 1. Reduzir largura da tela para 390px (iPhone/Android). | Sidebar desktop colapsa; barra inferior fixa com 5 botões (*Cockpit*, *Projeto*, *Captura*, *Custos*, *Plantas*) assume o controle. | [ ] |
| **TC-19** | **Botão Central Flutuante de Captura** | 1. Clicar no botão circular de câmera no centro da barra inferior. | Abre instantaneamente o modal de OCR/Captura de etiqueta de loja para uso rápido no depósito. | [ ] |
| **TC-20** | **Ausência de Sobrecarga de Digitação no Mobile** | 1. Navegar por todas as abas no modo mobile. | Nenhuma tela exige digitação exaustiva de códigos de itens; foco em leitura de cards, avanço físico e fotos do RDO. | [ ] |

---

### 🔌 Suite 6: Resiliência Offline & PWA Cache
**Componentes:** `services/storageService.ts`, `OfflineQueueModal.tsx`

| ID | Cenário | Passos de Execução | Resultado Esperado | Status |
| :---: | :--- | :--- | :--- | :---: |
| **TC-21** | **Detecção de Desconexão (Offline)** | 1. No DevTools (F12), habilitar modo *Offline* na aba Network. | Badge no Header muda para `Offline`; ações de captura são enfileiradas localmente sem perda de dados. | [ ] |
| **TC-22** | **Limpeza de Cache e Forçar Atualização** | 1. Clicar no botão de versão `v1.2.4` com ícone de recarga no Header. | O sistema limpa caches do Service Worker e recarrega a página garantindo a última versão. | [ ] |
| **TC-23** | **Persistência de Dados (LocalStorage)** | 1. Recarregar a página (`F5`). | Todos os dados da obra piloto ICENV 2026, faturas e pranchas permanecem intactos. | [ ] |

### 🏛️ Suite 7: Arquitetura Multi-Nível v3.1 & Persistência PostgreSQL
**Componentes:** `CockpitScreen.tsx`, `ClientsScreen.tsx`, `ObraControlesScreen.tsx`, `NewProjectModal.tsx`

| ID | Cenário | Passos de Execução | Resultado Esperado | Status |
| :---: | :--- | :--- | :--- | :---: |
| **TC-24** | **Cadastro e Edição de Cliente** | 1. Acessar *Áreas Comuns → Clientes*.<br/>2. Criar ou editar cliente e salvar.<br/>3. Recarregar a página (`F5`). | Requisição `POST` / `PUT /api/v2/clientes` persistida no PostgreSQL e refletida após reload. | [ ] |
| **TC-25** | **Novo Projeto Agrupador e Nova Obra** | 1. No *Cockpit*, criar novo `ProjetoMacro`.<br/>2. Criar nova obra no modal *Nova Obra*.<br/>3. Recarregar a página (`F5`). | Chamadas `POST /api/v2/projetos-macro` e `POST /api/v2/projetos` persistem a árvore `Cliente → Projeto → Obra` no banco. | [ ] |
| **TC-26** | **Controles & Dados da Obra** | 1. Abrir *Controles & Dados* da obra ativa.<br/>2. Alterar endereço, mestre, área ou tetos e salvar.<br/>3. Recarregar a página (`F5`). | `PUT /api/v2/projetos/{id}` persiste os parâmetros no PostgreSQL e a obra reaparece atualizada após reload. | [ ] |

---

### 🔒 Suite 8: Isolamento Completo entre Obras
**Componentes:** `ExecutiveDashboardScreen.tsx`, `MobileCanteiroScreen.tsx`, `BlueprintsScreen.tsx`

| ID | Cenário | Passos de Execução | Resultado Esperado | Status |
| :---: | :--- | :--- | :--- | :---: |
| **TC-27** | **Zero Vazamento Financeiro no Dashboard** | 1. Selecionar `OBRA-02` (ou obra nova sem compras) e abrir *Visão da Obra*. | Exibir `R$ 0,00` de compras realizadas (sem herdar as 8 faturas ou o teto de `53.825` da Casa Pastoral). | [ ] |
| **TC-28** | **Checklist de Canteiro Isolado** | 1. No *Canteiro*, marcar item no checklist da `OBRA-01`.<br/>2. Trocar para `OBRA-02`. | O checklist da `OBRA-02` recarrega limpo (`canteiro_checklist_{project.id}`) e o cabeçalho exibe o código/nome da obra ativa. | [ ] |

---

## 4. Roteiro Prático de Execução

1. **Acessar a Aplicação:** Abrir o frontend no navegador (`http://localhost:3080` ou URL do HomeLab).
2. **Executar as 8 Suites Sequencialmente:** Preencher a coluna de status com `[OK]` ou apontar divergências.
3. **Verificar a Impressão Real:** Fazer teste com *Destino: Salvar como PDF* para a Lista de Balcão e para o Relatório do Cliente.
4. **Validar Persistência SQL:** Conferir registros gravados no `obras_dev_db` (porta `5435`) após `F5`.
