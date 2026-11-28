# 📐 Especificação Técnica de Engenharia (Tech Spec)
## Sistema de Gestão de Obras, Suprimentos e Canteiro — v3.1

---

### Controle do Documento
* **Projeto:** Sistema Integrado de Obras e Gestão de Suprimentos (ICENV 2026)
* **Versão:** 3.1 (Arquitetura Multi-Nível `Cliente → Projeto → Obras`, Persistência PostgreSQL & Isolamento por Obra)
* **Data de Emissão:** 27 de Novembro de 2026
* **Classificação:** Documentação Técnica de Arquitetura e Engenharia de Software
* **Ambientes Operacionais:**
  * **Produção HomeLab:** `192.168.15.176` (`docker-compose.homelab.yml` + Tailscale Serve HTTPS + DBeaver Desktop)
  * **Desenvolvimento Local:** `C:\Docker\projects\sistema_de_obras` (`docker-compose.dev.yml` em NTFS com hot-reload e sincronização Drive via `dev-sync.ps1`)

---

## 1. Visão Geral e Arquitetura do Sistema

O **Sistema de Obras** é uma plataforma distribuída offline-first e modular, desenvolvida para digitalizar a gestão física e financeira de reformas e construções civis. O ecossistema integra cotação em gôndola via OCR/IA multimodal, orçamento analítico com perda técnica paramétrica (+10%), rastreabilidade de compras reais com faturamento/parcelamento, controle de versionamento de pranchas arquitetônicas (R00, R01), acompanhamento de cronograma físico e relatórios para balcão de compras.

### 1.1 Topologia de Implantação

```
                                  [ Desktop Gestor / Engenharia ]
                                       |              |
                    DBeaver Desktop    |              | PWA Web Browser
                    (Porta 5435 SQL)   |              | (Porta 3080 HTTP)
                                       v              v
+-----------------------------------------------------------------------------------+
|  HomeLab Linux Host (192.168.15.176)                                              |
|                                                                                   |
|  +---------------------+      +---------------------+      +-------------------+  |
|  |  obras_frontend     |      |  obras_backend      |      |  obras_db         |  |
|  |  React 18 + Vite    | ---> |  FastAPI + Python   | ---> |  PostgreSQL 16    |  |
|  |  Porta 3080:5173    |      |  Porta 8080:8000    |      |  Porta 5435:5432  |  |
|  +---------------------+      +---------------------+      +-------------------+  |
|                                          |                                        |
|                                          v                                        |
|                             [ Storage /uploads & Plantas ]                        |
+-----------------------------------------------------------------------------------+
```

---

## 2. Modelo Relacional e Dicionário de Dados (PostgreSQL 16)

O banco relacional `obras_db` implementa 22 entidades relacionais em `src/backend/app/models/entities.py` organizadas em módulos com integridade referencial forte (`FOREIGN KEY`), chaves primárias alfanuméricas/UUIDs e tipos monetários exatos `NUMERIC(14,2)` / `NUMERIC(12,2)`. Na inicialização do FastAPI (`src/backend/app/main.py`), `ensure_schema_migrations()` aplica colunas aditivas de forma idempotente em bancos já existentes.

```mermaid
erDiagram
    CLIENTE ||--o{ PROJETO_MACRO : "possui"
    CLIENTE ||--o{ PROJETO : "contrata"
    PROJETO_MACRO ||--o{ PROJETO : "agrupa_obras"
    PROJETO ||--o{ AMBIENTE : "possui"
    PROJETO ||--o{ CENARIO : "contem"
    PROJETO ||--o{ ETAPA_OBRA : "cronograma"
    PROJETO ||--o{ SERVICO_MAO_OBRA : "contrata"
    PROJETO ||--o{ PLANTA_PROJETO : "documenta"
    PROJETO ||--o{ REQUISICAO_CAMPO : "recebe_pedidos"
    PROJETO ||--o{ COMPRA : "aloca_desembolso"
    
    AMBIENTE ||--o{ ITEM_PROJETO : "especifica"
    CENARIO ||--o{ ITEM_PROJETO : "composicao"
    MATERIAL ||--o{ ITEM_PROJETO : "insumo"
    CATEGORIA ||--o{ MATERIAL : "classifica"
    
    FORNECEDOR ||--o{ COMPRA : "fatura"
    FORNECEDOR ||--o{ PRECO_CAPTURA : "cotacao"
    MATERIAL ||--o{ PRECO_CAPTURA : "historico"
    
    COMPRA ||--o{ PARCELA_PAGAMENTO : "desembolso"
    COMPRA ||--o{ ITEM_COMPRA : "itens_nf"
    ITEM_PROJETO ||--o{ ITEM_COMPRA : "atende_item"
    
    PLANTA_PROJETO ||--o{ VERSAO_PLANTA : "versiona"
    ETAPA_OBRA ||--o{ DIARIO_OBRA_RDO : "registros"
    REQUISICAO_CAMPO ||--o{ ITEM_REQUISICAO : "itens_solicitados"
```

### 2.1 Especificação das Tabelas Principais

#### 2.1.0 `cliente` & `projeto_macro` (Hierarquia de Portfólio v3.1)
* `cliente`: Contratante global (`id`, `nome`, `tipo` [`Institucional`, `Residencial`, `Comercial`, `Pessoal`], `documento`, `contato_nome`, `telefone`, `email`, `cidade`, `observacoes`, `criado_em`).
* `projeto_macro`: Programa ou empreendimento agrupador vinculado a um cliente (`id`, `cliente_id` FK, `nome`, `descricao`, `status`, `pasta_documentos`, `data_inicio`, `data_previsao_fim`, `criado_em`).

#### 2.1.1 `projeto` (Obra Individual)
Entidade isolada de obra que agrupa frentes de serviço, parâmetros técnicos e limites orçamentários.
* `id` VARCHAR(36) PRIMARY KEY (ex: `proj-icenv-pastoral`, `proj-icenv-masculino`, `proj-icenv-2024`).
* `cliente_id` VARCHAR(36) (FK -> `cliente.id`), `projeto_macro_id` VARCHAR(36) (FK -> `projeto_macro.id`).
* `codigo_obra` VARCHAR(30) (ex: `OBRA-01`, `OBRA-02`), `nome` VARCHAR(150) NOT NULL, `status` VARCHAR(30) (`Planejamento`, `Em Execução`, `Concluído`, `Pausado`).
* `tipo_obra` VARCHAR(60), `endereco_obra` TEXT, `responsavel_tecnico` VARCHAR(120), `mestre_obra` VARCHAR(120), `regime_contratacao` VARCHAR(60).
* `area_total_m2` NUMERIC(10,2), `contingencia_percent` NUMERIC(5,2) DEFAULT 10.00, `observacoes_tecnicas` TEXT.
* `data_inicio` DATE, `data_previsao_fim` DATE.
* `orcamento_teto` NUMERIC(14,2): Valor total autorizado.
* `orcamento_mao_obra` NUMERIC(14,2): Previsão fechada de mão de obra.
* `orcamento_materiais` NUMERIC(14,2): Limite disponível para aquisição de insumos.
* `reserva_tecnica` NUMERIC(14,2): Contingência para imprevistos.

#### 2.1.2 `ambiente`
Frentes de serviço, cômodos ou setores com mensuração física de áreas.
* `id` VARCHAR(36) PRIMARY KEY (ex: `amb-pastoral`, `amb-masculino`, `amb-externa-pastoral`).
* `projeto_id` VARCHAR(36) NOT NULL (FK -> `projeto.id`).
* `nome` VARCHAR(100) NOT NULL.
* `area_piso` NUMERIC(10,2): Área de piso em m² (usado para dimensionar contrapiso e porcelanatos).
* `area_parede` NUMERIC(10,2): Área de paredes em m² (usado para azulejos e pintura).
* `perimetro` NUMERIC(10,2): Perímetro em metros lineares (usado para rodapés e peitoris).
* `planta_id` VARCHAR(36) (FK -> `planta_projeto.id`), `versao_planta_id` VARCHAR(36).
* `coordenadas_quadrante` VARCHAR(100): Eixo de localização (ex: `Eixo A-B / Parede Hidráulica`).

#### 2.1.3 `cenario` & `item_projeto` (WBS Orçamentário)
Estrutura de decomposição do trabalho (WBS) com precificação e perda técnica.
* `cenario.id` VARCHAR(36) PRIMARY KEY (ex: `cenario-pastoral-std`).
* `cenario.projeto_id` VARCHAR(36) NOT NULL (FK -> `projeto.id`).
* `cenario.nome` VARCHAR(150) NOT NULL, `cenario.ativo` BOOLEAN DEFAULT TRUE.
* `item_projeto.id` VARCHAR(36) PRIMARY KEY.
* `item_projeto.ambiente_id` VARCHAR(36) NOT NULL (FK -> `ambiente.id`).
* `item_projeto.material_id` VARCHAR(36) NOT NULL (FK -> `material.id`).
* `item_projeto.cenario_id` VARCHAR(36) NOT NULL (FK -> `cenario.id`).
* `item_projeto.qtd_necessaria_liquida` NUMERIC(10,2): Quantidade geométrica sem perdas.
* `item_projeto.margem_perda_pct` NUMERIC(5,2): Perda técnica paramétrica (10.00% padrão).
* `item_projeto.qtd_calculada_bruta` NUMERIC(10,2): Quantidade com perda aplicada.
* `item_projeto.qtd_embalagem_fechada` INTEGER: Embalagens inteiras a comprar (caixas/sacos).
* `item_projeto.preco_unitario_estimado` NUMERIC(12,2): Valor de referência unitário.

#### 2.1.4 `compra`, `parcela_pagamento` & `item_compra` (Módulo Financeiro)
Registro contábil e documental das notas fiscais e comprovantes de aquisição.
* `compra.id` VARCHAR(36) PRIMARY KEY (ex: `compra-telhanorte-005578`).
* `compra.projeto_id` VARCHAR(36) (FK -> `projeto.id`).
* `compra.fornecedor_id` INTEGER NOT NULL (FK -> `fornecedor.id`).
* `compra.numero_nf` VARCHAR(50): Número da NF-e, NFC-e ou Ordem de Venda.
* `compra.data_compra` DATE NOT NULL.
* `compra.valor_total` NUMERIC(12,2) NOT NULL.
* `compra.valor_frete` NUMERIC(12,2), `compra.valor_desconto_geral` NUMERIC(12,2).
* `compra.forma_pagamento` VARCHAR(30): `dinheiro`, `pix`, `cartao_credito`, `boleto`.
* `compra.quantidade_parcelas` INTEGER DEFAULT 1.
* `compra.foto_nf_url` TEXT: Caminho do PDF/imagem da nota fiscal.
* `parcela_pagamento.id` VARCHAR(36) PRIMARY KEY, `compra_id` (FK -> `compra.id`).
* `parcela_pagamento.numero_parcela` INTEGER, `data_vencimento` DATE, `valor_parcela` NUMERIC(12,2), `status` VARCHAR(20) (`Pago` ou `Pendente`).
* `item_compra.id` VARCHAR(36) PRIMARY KEY, `item_projeto_id` (FK -> `item_projeto.id`), `material_id` (FK -> `material.id`), `qtd_comprada` NUMERIC(10,2), `preco_unitario_real` NUMERIC(12,2).

#### 2.1.5 `planta_projeto` & `versao_planta` (Módulo de Pranchas)
Rastreabilidade de pranchas arquitetônicas e complementares.
* `planta_projeto.codigo_prancha` VARCHAR(50): Código mnemônico (ex: `ARQ-01`, `HID-01`).
* `planta_projeto.disciplina` VARCHAR(50): `Arquitetura`, `Hidráulica`, `Elétrica`, `Estrutural`.
* `versao_planta.revisao` VARCHAR(20): `R00`, `R01`, `R02`, `R_ASBUILT`.
* `versao_planta.status` VARCHAR(30): `Vigente`, `Superada`, `Em Revisão`.
* `versao_planta.metadados_extracao` JSON: Metadados extraídos das pranchas (áreas, pontos hidráulicos).

---

## 3. Reconciliação do Refaturamento Real (Obra ICENV 2026)

Na Reforma da Casa Pastoral, foram faturadas 8 compras reais consolidadas no banco de dados:

```
[ TOTAL FATURADO: R$ 19.932,96 ]
 ├── Quitado à Vista (Dinheiro): R$ 5.006,76 (25,12%)
 └── Parcelado em Aberto (Cartão): R$ 14.926,20 (74,88%)
      ├── Telhanorte (Venc. 17/11/2026): R$ 10.661,79 (3 faturas)
      └── Sodimac (6x Mensais até Abr/2027): R$ 4.264,41 (6 parcelas de R$ 710,73)
```

### 3.1 Tabela de Auditoria das Faturas Homologadas

| Chave de Registro (`id`) | NF / Pedido | Fornecedor | Data Emissão | Valor (R$) | Forma Pgto | Itens / Escopo Principal | Status Contábil |
| :--- | :---: | :--- | :---: | :---: | :---: | :--- | :---: |
| `compra-zumkeller-86007` | **86.007** | Depósito Zumkeller | 10/10/2026 | **R$ 4.196,59** | Dinheiro | 16 itens brutos: areia, cimento, pedra brita, blocos cerâmicos, vigas, laje H8, tinta emborrachada e frete | **Quitado** ✅ |
| `compra-zumkeller-86006` | **86.006** | Depósito Zumkeller | 10/10/2026 | **R$ 46,45** | Dinheiro | Plafon LED Sobrepor 24W Quadrado Ourolux | **Quitado** ✅ |
| `compra-longametragem-92041` | **92.041** | Longametragem Ferragens | 15/10/2026 | **R$ 52,80** | Dinheiro | 24 canaletas cerâmicas baianas para viga de respaldo | **Quitado** ✅ |
| `compra-zumkeller-86653` | **86.653** | Depósito Zumkeller | 16/10/2026 | **R$ 710,92** | Dinheiro | Tubulações soldáveis Krona 50/25, conexões esgoto 100/75, 20 sc brita e frete | **Quitado** ✅ |
| `compra-telhanorte-53813` | **53.813** | Telhanorte | 17/10/2026 | **R$ 3.261,79** | Cartão 1x | 37 itens: conexões Tigre, registros Deca, metais Docol Nova Logg, pintura Suvinil/Atlas | **Pendente** (17/11) ⏳ |
| `compra-telhanorte-005576` | **PED-005576** | Telhanorte | 17/10/2026 | **R$ 863,54** | Cartão 1x | 10,10 m² revestimento Fachada Mint 7,5x25cm e frete | **Pendente** (17/11) ⏳ |
| `compra-telhanorte-005578` | **PED-005578** | Telhanorte | 17/10/2026 | **R$ 6.636,46** | Cartão 1x | Porcelanato Eliane 90x90 (21,87m²), AC-III (13 sc), Bacia Smart Celite, Cuba Icasa, Vitrô Top Sul e frete | **Pendente** (17/11) ⏳ |
| `compra-sodimac-1918242567` | **OV-1918242567** | Sodimac | 18/10/2026 | **R$ 4.264,41** | Cartão 6x | 2 Janelas venezianas 6F 100x150cm CRV dormitórios e frete | **Pendente** (6 parcelas) ⏳ |

> **Consolidação Nov/2026 (`seed_nfs_nov2026.py`):** O piloto ICENV 2026 foi expandido para **23 faturas** auditadas (Outubro + Novembro/2026), totalizando **R$ 39.926,04** em compras brutas, **R$ 956,44** em devoluções com crédito (`DEV-005575` de R$ 863,54 e `DEV-53813-C21` de R$ 92,90) e **R$ 38.969,60** de custo líquido alocado (`R$ 25.540,51` em `OBRA-01` Casa Pastoral + `R$ 13.429,09` em `OBRA-02` Banheiro Feminino Opção 2).

---

## 4. Especificação de Contratos da API REST (FastAPI v2)

Prefixos de rota atendidos: `/api/v2/*` (e retrocompatibilidade em `/api/*`).

### 4.0 Módulo de Clientes, Projetos Macro & Cockpit
* `GET /api/v2/clientes`, `POST /api/v2/clientes`, `PUT /api/v2/clientes/{cliente_id}`: Listagem, criação e atualização do cadastro global de clientes.
* `GET /api/v2/projetos-macro`, `POST /api/v2/projetos-macro`: Listagem (com filtro opcional `?cliente_id=`) e criação de projetos agrupadores.
* `GET /api/v2/cockpit/distribuicao`: Retorna a árvore consolidada `Cliente → Projeto → Obras` com totais de compras e percentual físico médio por obra, além de `obras_sem_vinculo`.

### 4.1 Módulo de Projetos & WBS

#### `GET /api/v2/projetos`
Retorna a listagem agregada de todos os projetos (obras) cadastrados com vínculo (`cliente_id`, `projeto_macro_id`, `codigo_obra`), características técnicas e métricas consolidadas.
* **Response 200 OK (resumo):**
```json
[
  {
    "id": "proj-icenv-pastoral",
    "cliente_id": "cli-icenv",
    "projeto_macro_id": "macro-icenv-2026",
    "codigo_obra": "OBRA-01",
    "nome": "1ª Fase: Banheiro Casa Pastoral — Obra ICENV 2026",
    "status": "Em Execução",
    "tipo_obra": "Reforma Sanitária & Alvenaria",
    "endereco_obra": "Casa Pastoral — Complexo ICENV",
    "responsavel_tecnico": "Sandro Almeida",
    "mestre_obra": "Wagner",
    "regime_contratacao": "Empreitada Mão de Obra + Compra Direta",
    "area_total_m2": 3.3,
    "contingencia_percent": 10.0,
    "data_inicio": "2026-10-13",
    "data_previsao_fim": "2026-11-02",
    "orcamento_teto": 39000.0,
    "orcamento_mao_obra": 17000.0,
    "orcamento_materiais": 22000.0,
    "reserva_tecnica": 3000.0,
    "total_ambientes": 3,
    "total_itens_wbs": 0,
    "total_compras_count": 8,
    "total_compras_valor": 19932.96,
    "percentual_concluido_medio": 46.7
  }
]
```

#### `POST /api/v2/projetos`, `PUT /api/v2/projetos/{projeto_id}` & `DELETE /api/v2/projetos/{projeto_id}`
Criação de nova obra (com geração automática de `Cenário Executivo Padrão`), atualização parcial/completa de parâmetros cadastrais/orçamentários via `ObraControlesScreen` e remoção de obra.

#### `GET /api/v2/projetos/{projeto_id}`
Retorna a árvore WBS hierárquica completa do projeto, incluindo ambientes, cenários, itens com perdas calculadas, etapas do cronograma, contratos de mão de obra e compras.

#### `GET /api/v2/projetos/{projeto_id}/itens`
Retorna os itens de orçamento em formato plano para alimentação de tabelas do frontend.
* **Query Params:** `cenario_id` (opcional), `ambiente_id` (opcional).
* **Campos Retornados:** `id`, `ambiente_nome`, `material_nome`, `fabricante`, `classe`, `tipo`, `unidade`, `quantidade_liquida`, `margem_perda_pct`, `quantidade_bruta`, `quantidade_embalagem`, `preco_unitario`, `preco_total`, `comprado`.

#### `POST /api/v2/projetos/{projeto_id}/itens`
Insere novo item no WBS.
* **Payload:**
```json
{
  "ambiente_id": "amb-pastoral",
  "material_id": "mat-br-cimento-cp2",
  "cenario_id": "cenario-pastoral-std",
  "qtd_necessaria_liquida": 15.0,
  "margem_perda_pct": 5.0,
  "qtd_embalagem_fechada": 15,
  "preco_unitario_estimado": 45.90
}
```
* **Cálculo Automático no Backend:**
  $$Q_{bruta} = \text{round}(Q_{liquida} \times (1 + \frac{\text{margem}}{100}), 2)$$

#### `PUT /api/v2/projetos/{projeto_id}/itens/{item_id}` & `DELETE /api/v2/projetos/{projeto_id}/itens/{item_id}`
Atualização e exclusão atômica de itens com recálculo automático de subtotais.

#### `PATCH /api/v2/projetos/{projeto_id}/itens/{item_id}/status`
Atualiza o ciclo de vida do item na WBS (`ativo`, `devolvido`, `substituido`), vinculando `substitui_item_id` e `motivo_devolucao`. Itens marcados como `devolvido` ou `substituido` são excluídos da composição e têm seu subtotal zerado.

### 4.2 Módulo Financeiro, Repositório Único de NFs, Devoluções & Suprimentos

* `GET /api/v2/financeiro/compras`: Suporta filtro `?projeto_id=proj-icenv-pastoral` e retorna fornecedores, alocações entre fases (`nf_alocacao_fase`), parcelas e itens detalhados (incluindo devoluções por item).
* `POST /api/v2/financeiro/compras`: Registro de compra com emissão automática de parcelas de desembolso no calendário (`parcela_pagamento`) e suporte a condição À vista / Parcelado em `N` vezes.
* `PATCH /api/v2/compras/{compra_id}/pagamento`: Atualiza forma de pagamento e número de parcelas, recalculando o cronograma de desembolso.
* `POST /api/v2/compras/{compra_id}/split`: Executa o rateio (`unico`, `percentual`, `valor_manual`, `por_item`) de uma nota fiscal entre fases/obras do cliente via `nf_split_service.py`.
* `POST /api/v2/compras/{compra_id}/devolucao`: Registra devolução integral ou parcial por item (`item_devolucao`), calcula o crédito proporcional mantendo o frete realizado e as parcelas originais intactas, gera `credito_fornecedor` e permite devolução imediata ou troca na WBS (`devolucao_service.py`).
* `GET /api/v2/clientes/{cliente_id}/repositorio-nfs` & `POST /api/v2/clientes/{cliente_id}/repositorio-nfs/scan`: Consolida as NFs ingeridas do cliente, detecta pendências de alocação e realiza varredura SHA-256 na pasta `04. Rep_NFs`.
* `GET /api/v2/clientes/{cliente_id}/creditos` & `POST /api/v2/creditos/{credito_id}/aplicar`: Lista créditos disponíveis por fornecedor e aplica abatimentos (`credito_aplicacao`) em novas compras com emissão de `parcela_pagamento` apenas sobre o saldo líquido remanescente.
* `GET /api/v2/compras/parcelas` & `GET /api/v2/relatorios/executivo-financeiro`: Listagem analítica de desembolsos futuros e consolidado financeiro executivo.
* `GET /api/v2/suprimentos/fornecedores`: Lista de parceiros e depósitos homologados com histórico.
* `GET /api/v2/suprimentos/materiais`: Catálogo mestre com último preço capturado e especificações de embalagem.

### 4.3 Módulo de Plantas e Pranchas

* `GET /api/v2/projetos/{projeto_id}/plantas`: Retorna pranchas cadastradas exclusivamente para o `projeto_id` informado (`codigo_prancha`, `disciplina`, `arquivo_url`) com todo o histórico de versões (`revisao: R00, R01`, `status: Vigente/Superada`, notas de revisão do arquiteto e metadados extraídos).
* `POST /api/v2/projetos/{projeto_id}/plantas`: Cadastra uma nova prancha vinculada à obra e cria sua revisão inicial (`R00` por padrão) com registro em `registro_auditoria`.
* `POST /api/v2/plantas/{planta_id}/versoes`: Registra nova revisão (`R01`, `R02`, etc.), marcando versões anteriores como `Superada` e gravando auditoria.
* `GET /api/v2/plantas/comparar-versoes?versao_a_id=...&versao_b_id=...`: Compara notas e metadados entre duas revisões de prancha.

---

## 5. Arquitetura Frontend & Design System (v3.1)

### 5.1 Especificação de Tokens de Design
O frontend adota o tema **Dark Engineering Cockpit**, otimizado para alto contraste e legibilidade em dispositivos móveis no canteiro e em telas desktop de escritório:

* **Background Base:** `#060911` (Canvas) e `#0b0f19` (Cards e Container Área da Obra)
* **Superfícies Auxiliares:** `#070a12` (Sidebar), `#090d16` (Header / Navegação Mobile) e `#0f172a` (Sub-cards)
* **Bordas Estruturais:** `#1e293b` (Slate 800) e `#334155` (Slate 700)
* **Acentos e Ações:**
  * Primário / Identidade de Obra: `#f59e0b` / `#fbbf24` (Amber 500/400)
  * Sucesso / Executado / Concluído: `#10b981` (Emerald 500)
  * Informativo / Engenharia: `#3b82f6` / `#38bdf8` (Blue / Sky)
  * Perigo / Estouro: `#f43f5e` / `#ef4444` (Rose / Red)
* **Tipografia Numérica:** `font-mono tabular-nums` obrigatório em todos os valores monetários, metragens quadradas e quantitativos, garantindo alinhamento perfeito de colunas.

### 5.2 Navegação Estratificada em 3 Zonas e Isolamento por `projetoId`
A barra lateral de navegação (`Sidebar.tsx`) e o `Header.tsx` segregam o escopo em 3 zonas independentes:

1. **Portfólio Global:** `CockpitScreen.tsx` (`cockpit`) — Visão hierárquica `Cliente → Projeto Agrupador → Obras` com criação de projetos macro e atalhos diretos.
2. **Área da Obra (Container Isolado):** Opera estritamente sobre o `activeProject.id` selecionado, sem fallbacks hardcoded entre obras:
   - *Visão da Obra* (`ExecutiveDashboardScreen.tsx`)
   - *Controles & Dados* (`ObraControlesScreen.tsx`)
   - *Engenharia* (`BlueprintsScreen.tsx` vinculada a `/api/v2/projetos/{projetoId}/plantas`)
   - *Planejamento* (`PhysicalTrackingScreen.tsx`)
   - *Canteiro de Campo* (`MobileCanteiroScreen.tsx` com checklist isolado por `canteiro_checklist_${project.id}`)
   - *Orçamentos (WBS)* (`BudgetScreen.tsx`)
   - *Compras & NFs* (`ExecutionScreen.tsx`)
3. **Áreas Comuns · Cadastros:** Base compartilhada isolada da obra ativa:
   - *Clientes* (`ClientsScreen.tsx`)
   - *Catálogo de Insumos* (`CatalogScreen.tsx`)
   - *Lojas & Fornecedores* (`SuppliersScreen.tsx`)
   - *Taxonomia & SINAPI* (`TaxonomyModal.tsx`)

### 5.3 Sincronização Bidirecional com PostgreSQL (`apiService.ts`)
O serviço `src/frontend/src/services/apiService.ts` hidrata na inicialização (`App.tsx`) os clientes, projetos macro, obras e distribuição do cockpit a partir do FastAPI/PostgreSQL (mantendo `storageService.ts` como cache local resiliente) e persiste criações/edições de clientes, projetos macro, obras (`NewProjectModal.tsx` e `ObraControlesScreen.tsx`), pranchas e revisões (`BlueprintsScreen.tsx`).

### 5.4 Impressão Pautada de Balcão (A4 Print-Ready)
O componente `PrintBalcaoModal.tsx` e o endpoint `GET /api/v2/impressoes/lista-compras` geram ordens de compra limpas formatadas especificamente para impressão monocromática A4 (`@media print`), com linhas para anotação de preços reais e vistos de vendedores em depósitos locais.

---

## 6. Procedimentos de Operação e Auditoria SQL (DBeaver)

O gestor e a equipe técnica realizam inspeções e auditorias analíticas através do **DBeaver Desktop**:

### 6.1 Perfil de Conexão no DBeaver
* **Driver:** PostgreSQL
* **Host:** `192.168.15.176`
* **Port:** `5435`
* **Database:** `obras_db`
* **User:** `obras_user`
* **Password:** `obras_secure_pass_2026`

### 6.2 Queries Operacionais Homologadas

#### Auditoria Financeira Consolidada:
```sql
SELECT 
    p.id AS projeto_id,
    p.nome AS projeto,
    p.orcamento_teto,
    p.orcamento_materiais,
    COALESCE(SUM(c.valor_total), 0) AS total_compras_faturadas,
    (p.orcamento_materiais - COALESCE(SUM(c.valor_total), 0)) AS saldo_materiais
FROM projeto p
LEFT JOIN compra c ON c.projeto_id = p.id
GROUP BY p.id, p.nome, p.orcamento_teto, p.orcamento_materiais;
```

#### Fluxo de Desembolso Futuro por Vencimento:
```sql
SELECT 
    pp.data_vencimento,
    c.numero_nf,
    f.nome AS fornecedor,
    pp.numero_parcela,
    c.quantidade_parcelas,
    pp.valor_parcela,
    pp.status
FROM parcela_pagamento pp
JOIN compra c ON c.id = pp.compra_id
JOIN fornecedor f ON f.id = c.fornecedor_id
WHERE pp.status = 'Pendente'
ORDER BY pp.data_vencimento;
```

---

## 7. DevOps, Resiliência e Manutenção

### 7.1 Gestão de Containers Docker (HomeLab & Dev Local)

**Produção HomeLab (`docker-compose.homelab.yml`):**
```bash
# Reiniciar backend após atualizações
docker restart obras_backend

# Inspecionar logs em tempo real
docker logs -f obras_backend --tail 50

# Executar rotina de re-seed e migração
docker exec obras_backend python -m app.db.seed_projetos_completo
```

**Desenvolvimento Local Windows (`C:\Docker\projects\sistema_de_obras\docker-compose.dev.yml`):**
```powershell
# Subir ambiente Dev (obras_dev_frontend:3080, obras_dev_backend:8080, obras_dev_db:5435)
docker compose -f "C:\Docker\projects\sistema_de_obras\docker-compose.dev.yml" up -d --build

# Sincronizar Drive <-> Dev (NTFS compatível com bind-mounts WSL2)
powershell -ExecutionPolicy Bypass -File "C:\Docker\projects\sistema_de_obras\dev-sync.ps1" -Direction to-dev
powershell -ExecutionPolicy Bypass -File "C:\Docker\projects\sistema_de_obras\dev-sync.ps1" -Direction to-drive
```

### 7.2 Rotina de Backup do Banco (`pg_dump`)

```bash
# Execução de snapshot atômico do banco
docker exec -t obras_db pg_dump -U obras_user -d obras_db -F c -b -v -f /var/lib/postgresql/data/backup_obras_$(date +%Y%m%d_%H%M%S).dump
```

---

## 8. Arquitetura de Integração Agêntica e Canteiro (Fase 3 & Automação WhatsApp)

A Fase 3 estabelece o fluxo contínuo e sem atrito entre o homem de campo (Mestre de Obras / Pedreiro) e o gestor:

```mermaid
flowchart LR
    WA["📱 WhatsApp Canteiro\nGrupo 'Obra ICENV'"]
    EVO["⚡ Evolution API v2\nhttps://whatsapp.icenvsp.com.br\nInstância: obras-canteiro"]
    N8N["⚙️ n8n (Oracle VPS)\nWorkflow: LTaP8RbG4OgBQEWz"]
    API["🏢 FastAPI Backend (HomeLab)\nhttp://100.103.48.39:8080"]
    PG[("🐘 PostgreSQL 16\nobras_db")]
    FE["💻 Frontend React (PWA)\nhttp://192.168.15.176:3080"]

    WA -->|Mensagem no grupo| EVO
    EVO -->|Webhook HTTPS| N8N
    N8N -->|POST /api/v2/webhooks/n8n/requisicao| API
    API -->|INSERT requisicao_campo, item_requisicao| PG
    API -->|JSON formatado de confirmação| N8N
    FE -->|GET /api/v2/ia/requisicoes (Polling 15s)| API
    FE -->|PATCH /api/v2/ia/requisicoes/{id}/status| API
```

### 8.1 Componentes e Credenciais Homologadas
* **Evolution API v2:**
  - URL Base: `https://whatsapp.icenvsp.com.br`
  - Global API Key: `obras_evolution_secret_2026`
  - Instância do Canteiro: `obras-canteiro`
  - Grupo Oficial Monitorado: `120363411158164621@g.us` (*"Obra ICENV"*)
  - Webhook configurado: `https://n8n.icenvsp.com.br/webhook/whatsapp-obras-inbound`
* **n8n Automation Engine:**
  - URL: `https://n8n.icenvsp.com.br`
  - Workflow Ativo: `[Obras] WhatsApp Canteiro - Grupo Obra ICENV` (`id: LTaP8RbG4OgBQEWz`)
  - Filtro de Segurança e Privacidade: `{{ $json.body.data.key.remoteJid === "120363411158164621@g.us" && !$json.body.data.key.fromMe }}`
* **FastAPI Backend (HomeLab):**
  - IP Tailscale: `100.103.48.39:8080` | IP Local: `192.168.15.176:8080`
  - Endpoints Relevantes:
    - `POST /api/v2/webhooks/n8n/requisicao`: Ingestão vinda do n8n.
    - `POST /api/v2/ia/processar-requisicao-mensagem`: Processador NLP / matching de catálogo.
    - `GET /api/v2/ia/requisicoes`: Lista requisições e itens para o frontend.
    - `PATCH /api/v2/ia/requisicoes/{id}/status`: Atualiza aprovação da requisição.
* **Frontend Single Source of Truth:**
  - Removido completamente o botão e rotina *"Recarregar Piloto"*, impedindo sobrescrita de dados locais com mocks.
  - Implementado `apiService.ts` conectando os componentes visuais diretamente ao PostgreSQL.
  - Adicionado card interativo em `MobileCanteiroScreen.tsx` com atualização em tempo real (15 segundos) e botão de homologação rápida.

---
*Documento homologado pela Engenharia de Sistemas e Diretoria de Obras ICENV.*

