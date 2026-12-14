# 🏗️ Sistema de Obras — App de Gestão de Materiais e Controle de Canteiro

Sistema modular para gestão integrada de suprimentos, orçamentos e acompanhamento de obras e reformas.

O produto nasce para resolver a dispersão de dados na construção civil, conectando o momento de **captura de etiquetas de preços em lojas físicas** (via OCR com visão computacional / IA multimodal) até o **controle de compras, desembolso financeiro e avanço físico no canteiro**.

---

## 🎯 Proposta de Valor e Fluxo Contínuo

```mermaid
graph LR
    A[📷 Captura em Loja<br/>OCR Multimodal] --> B[🏷️ Catálogo Homologado<br/>Fator Embalagem & Preços]
    B --> C[📊 Detalhamento em Tabela<br/>Grupos, Categorias & Perda %]
    C --> D[📋 Lista de Cotação & Compras<br/>Status Planejado x Comprado]
    D --> E[💰 Execução Financeira<br/>À Vista & Parcelado]
    E --> F[📋 Diário de Obra RDO<br/>Avanço Físico 5 Semanas]
```

1. **Captura em Loja Física:** Fotografar etiquetas em gôndolas e caixas de materiais, extraindo marca, SKU, preço à vista/prazo e unidade com auxílio de IA e confirmação humana.
2. **Catalogação Parametrizada:** Histórico de preços por loja e cálculo de fator de embalagem (conversão de m² de projeto para caixas fechadas, kg para sacos, etc.).
3. **Detalhamento do Projeto em Tabela:** Estruturação hierárquica por Grupos (Classes) e Categorias, com visual compacto em tabela de engenharia, cálculo automático de perda técnica (+5% a +15%) e subtotais dinâmicos.
4. **Gestão de Aquisições e Cotações:** Acompanhamento do status de compra (Planejado vs Comprado com 1 clique), métricas de desembolso pendente e exportação de **Lista de Cotação (CSV)** para levar a depósitos.
5. **Execução Financeira:** Controle de compras com comprovantes fiscais e gestão de fluxo de caixa (à vista vs parcelado no cartão).
6. **Acompanhamento Físico (RDO):** Cronograma de execução sequencial e diário de obra com registro fotográfico.

---

## 🏛️ Projeto Piloto em Produção: Obra ICENV 2026

O sistema opera com o caso real da **Igreja Cristã Evangélica Nova Vida**, estruturado em duas fases sequenciais:
* **Fase 1 (Em Execução Inicial — Início: 13/10/2026):**
  * `1ª Fase: Banheiro Casa Pastoral — Obra ICENV 2026`
  * Mão de Obra Wagner: R$ 17.000,00 | Materiais: R$ 8.500,00 (Área: 3,3 m² piso / 23 m² paredes).
  * Prazo: 3 semanas (13/10 a 02/11/2026).
* **Fase 2 (Sequencial — Início Previsto: 03/11/2026):**
  * `2ª Fase: Banheiro Masculino Igreja — Obra ICENV 2026`
  * Mão de Obra Wagner: R$ 15.500,00 | Materiais: R$ 12.825,00 (Área: 10 m² piso / 37 m² paredes).
  * Prazo: 3 semanas (03/11 a 24/11/2026).
* **Pasta Oficial de Dados (Cliente Piloto):** `G:\Meu Drive\01 Projetos\sistema_de_obras\clientes\icenv_2026` *(migrada de `H:\Meu Drive\01. ICENV\Obras_2026` em 16/11/2026)*
* **Orçamento Teto Consolidado:** **R$ 53.825,00** (Mão de Obra: R$ 32.500,00 | Materiais: R$ 21.325,00).

---

## 🔌 Arquitetura Backend-First (PostgreSQL Fonte Única) & Acesso Web/Mobile

O aplicativo opera em arquitetura **Backend-First** conectada diretamente à API FastAPI e ao **PostgreSQL 16** (fonte única da verdade), utilizando `@tanstack/react-query` para cache, deduplicação de requisições e exibição explícita de erros HTTP, além de `sessionStorage` apenas para seleção de contexto de navegação:

* **URL Oficial com HTTPS Seguro:**  
  👉 **`https://ubuntu-server.tail01de12.ts.net`**  
  *(Servido via Tailscale Serve com certificado SSL Let's Encrypt nativo).*
* **Hospedagem 24/7:** Executado no **Home Lab (Notebook Dell)** (`192.168.15.176`), preservando integralmente os recursos da VPS Oracle-SGM.
* **Taxonomia Única (11 Classes Canônicas):** Classes padronizadas em `classe_material` (`ordem 10..110`, incluindo `Esquadrias & Vidraçaria` e `Materiais Diversos`) compartilhadas entre Catálogo, Orçamento WBS, Conciliação de NFs e Relatório PDF.
* **Relatório Executivo Unificado (JSON + PDF A4):** Consolidação direta em Python puro (`ReportLab`) em `GET /api/v2/relatorios/executivo` e `GET /api/v2/relatorios/executivo/pdf` com seleção livre de fases do cliente e alternância **Visão Executiva / Visão Analítica Completa**.
* **Acesso na Rede Local (Wi-Fi de Casa):** `http://192.168.15.176:3080`
* **Swagger / Documentação da API:** `http://192.168.15.176:8080/docs`

---

## 🏠 Operação e Infraestrutura no Home Lab (`ubuntu-server`)

O sistema roda containerizado 24/7 no **Notebook Dell (Home Lab)** com persistência de dados em disco local dedicado:

### 📊 Mapeamento de Serviços e Portas
| Serviço | Container | Porta Externa | Porta Interna | Volume Persistente |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend React** | `obras_frontend` | `3080` | `5173` | Build / App React + React Query |
| **Backend API** | `obras_backend` | `8080` | `8000` | `/srv/dados/obras/uploads` |
| **PostgreSQL 16** | `obras_db` | `5435` | `5432` | `/srv/dados/obras/pgdata` |

### 🛠️ Comandos de Gestão Operacional via SSH
```bash
# Conectar no servidor
ssh homelab

# Navegar até o diretório da aplicação
cd /srv/dados/obras/app

# Subir / reiniciar todos os serviços
docker compose -f docker-compose.homelab.yml up -d

# Visualizar logs em tempo real
docker compose -f docker-compose.homelab.yml logs -f

# Fazer backup do banco de dados PostgreSQL
docker exec obras_db pg_dump -U obras_user -d obras_db --clean --if-exists > /srv/dados/obras/data/obras_db_backup.sql
```

---

## 💻 Ambiente Docker de Desenvolvimento Local (Estação Windows)

Para desenvolver e testar sem impactar o ambiente de produção do Home Lab, o projeto opera com uma stack isolada em `C:\Docker\projects\sistema_de_obras` (NTFS real, compatível com bind mounts WSL2 e hot-reload):

| Serviço | Container Dev | Porta | Hot-Reload / Função |
| :--- | :--- | :--- | :--- |
| **Frontend Dev** | `obras_dev_frontend` | `3080` (`http://localhost:3080`) | Vite HMR com polling + proxy `/api` |
| **Backend Dev** | `obras_dev_backend` | `8080` (`http://localhost:8080/docs`) | `uvicorn --reload` + migração aditiva automática |
| **PostgreSQL 16 Dev** | `obras_dev_db` | `5435` | Volume isolado `obras_dev_pgdata` |

```powershell
# Subir ambiente dev a partir do workspace NTFS
docker compose -f "C:\Docker\projects\sistema_de_obras\docker-compose.dev.yml" up -d --build

# Sincronizar alterações entre Google Drive (canônico) e C:\Docker\projects\sistema_de_obras (dev)
powershell -ExecutionPolicy Bypass -File "C:\Docker\projects\sistema_de_obras\dev-sync.ps1" -Direction to-dev
powershell -ExecutionPolicy Bypass -File "C:\Docker\projects\sistema_de_obras\dev-sync.ps1" -Direction to-drive
```

---

## 🧭 Estrutura do Repositório

| Diretório / Arquivo | Descrição |
| :--- | :--- |
| [`📁 docs/`](./docs/) | Prontuário do produto, Tech Spec v3.1, plano de testes e modelo de dados detalhado. |
| [`📁 vault/`](./vault/) | Base de conhecimento (Vault) com decisões arquiteturais, handoffs, benchmarking 2024 e premissas. |
| [`📁 data/`](./data/) | Seeds e esquemas iniciais de dados (lojas homologadas, taxonomia de materiais). |
| [`📁 src/`](./src/) | Código-fonte da aplicação (Frontend React/Vite + Backend FastAPI). |
| [`📁 .agents/`](./.agents/) | Regras operacionais (`obras-gestor.md`) e skills do ecossistema (`obras-gestor`, `icenv-edificacao`). |
| `📄 docker-compose.dev.yml` / `dev-sync.ps1` | Stack Docker Dev local (NTFS) e sincronização bidirecional com o Google Drive. |
| `📁 clientes/` | Projetos de clientes (CAD, BIM, memoriais, fotos e orçamentos; ignorado no `.gitignore` e sincronizado via Google Drive). |

---

## 🚀 Status de Desenvolvimento

* [x] **v1.0:** Prontuário inicial de produto e requisitos de alto nível.
* [x] **v1.1:** Separação do repositório dedicado, incorporação do benchmarking 2024, criação do Vault e expansão do modelo relacional.
* [x] **v1.2:** Implementação do **Módulo 1 (Captura & Cadastro Inteligente)**:
  - PWA Mobile-First instalável no smartphone para uso no corredor de lojas e depósitos.
  - OCR Multimodal assistido com extração automática de marca, SKU, preço à vista e a prazo.
  - Conversor dinâmico de fator de embalagem.
* [x] **v2.0:** Módulo de **Detalhamento Executivo de Projetos**:
  - Separação da obra em duas fases sequenciais com alternância rápida (Casa Pastoral e Banheiro Masculino).
  - Tabela compacta de quantitativos por grupos e categorias com cálculo de perda técnica (+5% a +15%).
  - CRUD completo de itens integrado à base homologada de materiais.
  - Painel de evolução das aquisições com alternância de status Planejado x Comprado em 1 clique.
  - Exportação de Lista de Cotação para lojas (CSV) e Orçamento Executivo (CSV/PDF).
* [x] **v3.0 (Fase 3): Automação Agêntica de Canteiro & WhatsApp Inbound**:
  - Integração via WhatsApp com **Evolution API v2** (`https://whatsapp.icenvsp.com.br`) e **n8n** (`https://n8n.icenvsp.com.br`).
  - Escuta exclusiva do grupo oficial `"Obra ICENV"` (`120363411158164621@g.us`) com descarte seguro de mensagens de fora do canteiro.
  - Processamento de mensagens e transcrição de áudio via IA com matching de catálogo e persistência direta no PostgreSQL (`requisicao_campo` e `item_requisicao`).
  - Painel em tempo real no PWA (`MobileCanteiroScreen.tsx`) com polling automático (15s) e botão de homologação.
  - Remoção definitiva da rotina *"Recarregar Piloto"*, estabelecendo o banco de dados como Single Source of Truth.
* [x] **v3.1 (Arquitetura Multi-Nível, Persistência PostgreSQL & Isolamento por Obra):**
  - Hierarquia em 3 níveis: **Cliente → Projeto (`ProjetoMacro`) → Obras (`Projeto`)**.
  - **Cockpit Executivo (`CockpitScreen.tsx`):** Distribuição consolidada Cliente / Projeto / Obras com telemetria físico-financeira e atalhos diretos para cada frente da obra.
  - **Área da Obra Ativa (Isolada):** Agrupamento dedicado para cada obra (*Visão da Obra*, *Controles & Dados* em `ObraControlesScreen.tsx`, *Engenharia*, *Planejamento*, *Canteiro*, *Orçamentos WBS* e *Compras & NFs*).
  - **Áreas Comuns Separadas:** Base compartilhada isolada na navegação (*Clientes* em `ClientsScreen.tsx`, *Catálogo de Insumos*, *Lojas & Fornecedores* e *Taxonomia & SINAPI*).
  - **API Backend & Sincronização (`apiService.ts`):** Novos modelos `Cliente` e `ProjetoMacro`, endpoints `/clientes`, `/projetos-macro`, `/cockpit/distribuicao`, `POST`/`PUT /projetos/{id}`, `/projetos/{id}/plantas` e `/plantas/{id}/versoes`, migração aditiva automática na inicialização do FastAPI e persistência bidirecional de `ClientsScreen`, `CockpitScreen`, `ObraControlesScreen`, `NewProjectModal` e `BlueprintsScreen`.
  - **Isolamento Estrito por `projetoId`:** Remoção de fallbacks hardcoded em `BlueprintsScreen.tsx`, `ExecutiveDashboardScreen.tsx` e `MobileCanteiroScreen.tsx`.
* [x] **v3.2 (Repositório Único de NFs, Split Multi-Fases, Devoluções por Item & Crédito em Loja):**
  - **Repositório Único de NFs & Split Multi-Fases:** Tela `NfRepositoryScreen.tsx`, modal `NfSplitModal.tsx`, serviço `nf_split_service.py` e entidade `NfAlocacaoFase` (`nf_alocacao_fase`) com varredura SHA-256 em `04. Rep_NFs` e rateio de notas entre fases/obras (`OBRA-01` Casa Pastoral e `OBRA-02` Banheiro Feminino Opção 2).
  - **Condições de Pagamento & Desembolso Dinâmico:** `PaymentConditionControl.tsx` e `paymentSchedule.ts` (À vista / Em `N` vezes / `credito_loja`), recálculo de `parcela_pagamento` via `PATCH /api/v2/compras/{id}/pagamento` preservando parcelas originais em devoluções por crédito.
  - **Devoluções Parciais por Item & Crédito em Loja:** `DevolucaoCreditoModal.tsx`, `devolucao_service.py`, entidades `ItemDevolucao`, `CreditoFornecedor` e `CreditoAplicacao`, gerando crédito proporcional dos itens devolvidos (frete mantido no custo realizado) e exclusão de itens `devolvido`/`substituido` da composição e do preço da WBS (`budgetComposition.ts`).
  - **Expansão Inline de Itens das NFs (`NfItensExpandPanel.tsx`):** Abertura dos itens das faturas no Cockpit da Obra (`ExecutiveDashboardScreen.tsx`), Execução Financeira (`ExecutionScreen.tsx`) e Repositório de NFs (`NfRepositoryScreen.tsx`) com fase alocada, status por item e atalho direto *Devolver / Trocar*.
  - **Auditoria & Reconciliação ICENV 2026 (`seed_nfs_nov2026.py`):** `23` NFs reconciliadas (`R$ 39.926,04` brutos, `R$ 956,44` em devoluções, `R$ 38.969,60` líquidos alocados entre `OBRA-01` `R$ 25.540,51` e `OBRA-02` `R$ 13.429,09`).
* [x] **v4.0 (Refatoração Backend-First, Taxonomia Única de 11 Classes & Relatório Executivo PDF):**
  - **PostgreSQL como Fonte Única da Verdade:** Remoção do modo offline (`sw.js`, `storageService.ts`, `OfflineQueueModal.tsx`, `initialData.ts`) e adoção de `@tanstack/react-query` + sessão leve em `sessionStorage` (`uiSession.ts`).
  - **Taxonomia Única (`classe_material`) & Migração `m001`:** 11 classes ordenadas (`ordem 10..110`) com `Esquadrias & Vidraçaria` e `Materiais Diversos`, saneamento único ICENV registrado em `migracao_aplicada`, rateio percentual via `NfAlocacaoFase`, devolução parcial proporcional sobre splits e edição inline de vínculo WBS e classe em itens pendentes e já vinculados.
  - **Relatório Executivo Unificado (JSON + PDF A4 ReportLab):** Seleção arbitrária de fases do cliente, alternância **Visão Executiva / Visão Analítica Completa** e descarga direta no `ExecutiveDashboardScreen.tsx` via `/api/v2/relatorios/executivo` e `/api/v2/relatorios/executivo/pdf`.