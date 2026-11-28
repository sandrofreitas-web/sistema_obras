# Handoff Técnico — Refatoração v3.1 & Ambiente Docker Dev

**Data:** 23/11/2026  
**Workspace Canônico (Drive):** `G:\Meu Drive\01 Projetos\sistema_de_obras`  
**Workspace Docker Dev (NTFS):** `C:\Docker\projects\sistema_de_obras`  
**Produção Home Lab:** `192.168.15.176` (`docker-compose.homelab.yml` — **intacta**)

---

## 1. O que foi implementado nesta entrega

### 1.1 Arquitetura Multi-Nível (`Cliente → Projeto → Obras`) e Separação de Áreas
* **Cockpit Global (`CockpitScreen.tsx`):** Tela inicial no desktop (`cockpit`) com KPIs globais e árvore **Cliente → Projeto Agrupador (`ProjetoMacro`) → Obras (`Projeto`)**, filtros e atalhos diretos para cada frente de cada obra.
* **Área da Obra Ativa (Isolada):**
  * `Sidebar.tsx` e `Navigation.tsx` estratificados em 3 zonas: **Portfólio Global**, **Área da Obra** (container isolado com identificador da obra/cliente/projeto) e **Áreas Comuns · Cadastros**.
  * `Header.tsx` com breadcrumb de escopo (`Cockpit` | `Cliente ▸ Projeto ▸ Obra` | `Áreas Comuns`) e controles contextuais.
  * `ObraControlesScreen.tsx`: gerenciamento independente das características e parâmetros de cada obra (`codigoObra`, `tipoObra`, `enderecoObra`, `responsavelTecnico`, `mestreObra`, `regimeContratacao`, `areaTotalM2`, tetos de Mão de Obra/Materiais, `contingenciaPercent`, `reservaTecnica`, observações técnicas).
* **Áreas Comuns Separadas:**
  * `ClientsScreen.tsx`: cadastro global de clientes.
  * `CatalogScreen.tsx`, `SuppliersScreen.tsx` e `TaxonomyModal.tsx` agrupados exclusivamente na zona de Áreas Comuns.
* **Modelo de Dados & API:**
  * `src/frontend/src/types.ts`, `initialData.ts`, `storageService.ts` e `NewProjectModal.tsx` atualizados com `Cliente`, `ProjetoMacro` e campos de características da obra.
  * `src/backend/app/models/entities.py` com tabelas `cliente` e `projeto_macro` e novos campos em `projeto`.
  * `src/backend/app/api/endpoints/projetos.py` com `/clientes`, `/projetos-macro`, `/cockpit/distribuicao` e `ProjetoCreateIn`/`ProjetoUpdateIn` expandidos.
  * `src/backend/app/main.py` com `ensure_schema_migrations()` (adiciona colunas novas em `projeto` de forma idempotente em bancos existentes).
  * `src/backend/app/db/seed.py` e `seed_projetos_completo.py` atualizados com seed `cli-icenv` → `macro-icenv-2026` → `OBRA-01`/`OBRA-02` e resolução dinâmica de `fornecedor_id` por nome para evitar conflito de FK em bancos zerados.

### 1.2 Ambiente Docker de Desenvolvimento Local
* **Arquivo:** `docker-compose.dev.yml` (rodando em `C:\Docker\projects\sistema_de_obras` porque o Docker Desktop WSL2 não monta bind-mounts de `G:\Meu Drive\`).
* **Containers ativos:**
  * `obras_dev_frontend` → `http://localhost:3080` (Vite HMR com `CHOKIDAR_USEPOLLING=true` + volume nomeado `obras_dev_node_modules`)
  * `obras_dev_backend` → `http://localhost:8080` (`uvicorn --reload` com mount de `./src/backend` e `./data`)
  * `obras_dev_db` → `localhost:5435` (`postgres:16-alpine`, volume `obras_dev_pgdata`)
* **Sincronização Drive ↔ Dev:** `dev-sync.ps1 -Direction to-dev` e `-Direction to-drive`.

### 1.3 Validações Concluídas
* `docker exec obras_dev_frontend npx tsc --noEmit` → `TSC_EXIT=0`
* `docker exec obras_dev_frontend npm run build` → `BUILD_EXIT=0` (`dist/` gerado em `7.06s`)
* `GET http://localhost:8080/api/health` → `healthy`
* `GET http://localhost:8080/api/cockpit/distribuicao` → retornando `cli-icenv` → `macro-icenv-2026` → `OBRA-01` e `OBRA-02`
* `GET http://localhost:3080/` → `HTTP 200`

---

## 2. Próximos Passos para o Agente do Sistema de Obras

1. **[x] Integrar Frontend ao Backend nas novas telas (`apiService.ts`) — *Concluído em 23/11/2026*:**
   - `apiService.ts` conectado aos endpoints `/api/v2/clientes` (`GET`, `POST`, `PUT`), `/api/v2/projetos-macro` (`GET`, `POST`), `/api/v2/cockpit/distribuicao` (`GET`), `POST`/`PUT /api/v2/projetos/{id}`, `/api/v2/projetos/{id}/plantas` e `/api/v2/plantas/{id}/versoes`.
   - `App.tsx` e `NewProjectModal.tsx` sincronizam `ClientsScreen`, `CockpitScreen` (criação de `ProjetoMacro`), `ObraControlesScreen` e novas obras bidirecionalmente com o PostgreSQL mantendo `storageService` como cache local.
2. **[x] Isolamento completo por `projetoId` nas telas internas da Obra — *Concluído em 23/11/2026*:**
   - `BlueprintsScreen.tsx` vinculada a `projetoId` e `projetoNome` via API `/projetos/{projetoId}/plantas` e `/plantas/{plantaId}/versoes`, sem fallback hardcoded da Casa Pastoral.
   - `ExecutiveDashboardScreen.tsx` e `MobileCanteiroScreen.tsx` limpos de fallbacks hardcoded (`53825`, compras fixas e cabeçalho fixo) e com recarga do checklist (`canteiro_checklist_${project.id}`) na troca de obra.
   - *(Observação residual:* `ProjectsScreen.tsx` ainda mantém um fallback legado de mão de obra na linha 179 caso `orcamentoMaoObra` esteja zerado; `ExecutionScreen.tsx` e `PhysicalTrackingScreen.tsx` já operam isolados sobre `project`).*
3. **[ ] Atualização do escopo da Fase 2 (`proj-icenv-masculino`):**
   - Conforme registrado em `vault/HANDOFF_MIGRACAO_ICENV_2026-11-16.md`, avaliar atualização do cadastro/escopo da Fase 2 para *Banheiro Feminino (Opção 2)* quando o cliente confirmar carga de itens.
4. **[x] Documentação e Fluxo de Trabalho Dev → Drive → Home Lab:**
   - Editar preferencialmente no workspace Dev (`C:\Docker\projects\sistema_de_obras`) ou sincronizar com `dev-sync.ps1 -Direction to-dev`.
   - Documentação principal (`README.md`, `docs/`, `.interface-design/system.md`, `.agents/skills/obras-gestor/SKILL.md` e `vault/`) atualizada para v3.1 em 27/11/2026.
   - Antes de finalizar qualquer ciclo, rodar `dev-sync.ps1 -Direction to-drive` para manter `G:\Meu Drive\01 Projetos\sistema_de_obras` atualizado e versionável via Git para deploy posterior no Home Lab (`docker-compose.homelab.yml`).
