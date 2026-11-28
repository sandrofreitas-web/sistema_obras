# Plano Arquitetural — Repositório de NFs por Cliente & Split de Valores entre Fases

**Data:** 27/11/2026  
**Escopo:** Sistema de Obras (`v3.2` proposta)  
**Caso de Uso Piloto:** Cliente `ICENV` (`cli-icenv`) — Projeto `macro-icenv-2026`, onde uma mesma Nota Fiscal atende simultaneamente mais de uma fase/obra (ex.: `Banheiro Casa Pastoral` + `Banheiro Feminino`, como `Andra_18Nov26.pdf`, `Zunkeller_17Nov26.pdf`, `Dep_Mat_Wagner_23Nov26.pdf`, `JER Deposito_27Nov.jpeg`).

---

## 1. Diagnóstico do Cenário Atual

1. **Vínculo 1:1 rígido em `compra.projeto_id`:**
   - Atualmente, a tabela `compra` (e a interface `CompraReal` no frontend) possui apenas uma FK `projeto_id`, assumindo que 100% da Nota Fiscal pertence a uma única obra/fase.
2. **Consequência prática no cliente ICENV:**
   - Conforme registrado em `clientes/icenv_2026/01_Projetos_e_Especificacoes/04. Rep_NFs/README.md`:
     - `Andra_18Nov26.pdf` (NFC-e `85.295`, `R$ 2.068,81`) contém materiais elétricos usados em **BF** (Banheiro Feminino) e **CP** (Casa Pastoral).
     - `Zunkeller_17Nov26.pdf` (`R$ 1.441,46`), `Dep_Mat_Wagner_23Nov26.pdf` (`R$ 564,10`) e `JER Deposito_27Nov.jpeg` (`R$ 1.230,00`) atendem múltiplas frentes.
     - `Leroy_18OUT26.pdf` e `Leroy_OUT26.pdf` são cópias do mesmo cupom fiscal (`NFC-e 60.323`), exigindo deduplicação no repositório.
     - `TelhaNorte_Devoluçao_10Nov26.pdf` (`R$ 863,54`) representa crédito/devolução vinculada a compra anterior.
   - Se lançada integralmente em apenas uma fase, distorce o custo realizado e o desembolso da fase; se duplicada nas duas fases, duplica o passivo financeiro e o cronograma de desembolso do cliente.

---

## 2. Arquitetura Proposta: Repositório Centralizado por Cliente + Rateio (`Split`) por Fase

### 2.1 Camada de Dados (PostgreSQL + TypeScript)

1. **Elevar a NF/Compra para o escopo do Cliente (`cliente_id`) e Projeto Macro (`projeto_macro_id`):**
   - `compra` passa a ter:
     - `cliente_id` (FK -> `cliente.id`, obrigatório no repositório)
     - `projeto_macro_id` (FK -> `projeto_macro.id`, opcional)
     - `projeto_id` (mantido nullable por compatibilidade legada / atalho quando 100% em uma fase)
     - `chave_acesso` (`VARCHAR(44)`, UNIQUE parcial quando preenchida, impedindo duplicidade da mesma NF-e/NFC-e)
     - `arquivo_hash_sha256` (`VARCHAR(64)`) e `arquivo_repositorio_path` (`TEXT`) apontando para o arquivo físico em `04. Rep_NFs/`
     - `tipo_documento`: `'compra' | 'devolucao_credito'` (permitindo abater créditos sem distorcer NFs originais)
     - `compra_origem_id` (FK auto-referenciada para vincular devoluções ao pedido original)

2. **Nova Tabela de Rateio: `nf_alocacao_fase`:**
   - `id` (`VARCHAR(36)` PK)
   - `compra_id` (FK -> `compra.id` ON DELETE CASCADE)
   - `projeto_id` (FK -> `projeto.id` — a Fase/Obra destinatária, ex: `proj-icenv-pastoral` ou `proj-icenv-feminino`)
   - `ambiente_id` (FK -> `ambiente.id`, opcional)
   - `criterio_split` (`'unico' | 'percentual' | 'valor_manual' | 'por_item'`)
   - `percentual_alocado` (`NUMERIC(6,3)`) — ex: `65.000`%
   - `valor_alocado` (`NUMERIC(12,2)`) — ex: `1344.73`
   - `observacoes` (`TEXT`)

3. **Rateio Granular por Item (`item_compra`):**
   - Adicionar `projeto_id` e `alocacao_id` (nullable) em `item_compra`.
   - Quando o usuário usa `criterio_split = 'por_item'`, cada item extraído da NF recebe sua fase destino (ex: Cabos 6mm -> Banheiro Feminino; Tinta Suvinil -> Casa Pastoral), e o backend calcula automaticamente o `valor_alocado` de cada fase somando seus itens + rateio proporcional de frete e desconto geral (`frete_fase = frete_total * (subtotal_itens_fase / subtotal_itens_nf)`).

4. **Invariante Financeira Obrigatória:**
   - Para toda NF confirmada com split:
     $$\sum_{i} \text{valor\_alocado}_i = \text{compra.valor\_total}$$
     *(com ajuste automático do centavo residual na última alocação e bloqueio de salvamento se houver divergência).*

---

## 3. Regras de Cálculo no Cockpit, Visão da Obra e Cronograma de Desembolso

1. **Visão da Obra (por Fase / `projeto_id`):**
   - **Realizado / Comprometido da Fase:** soma `nf_alocacao_fase.valor_alocado` onde `projeto_id == obra.id` (e não `compra.valor_total` inteiro!).
   - **Tabela Compras & NFs da Fase:** exibe a NF sinalizada com badge de rateio (ex.: `Rateada · 40% desta fase (R$ 827,52 de R$ 2.068,81)`), mantendo o link para o documento único no Repositório do Cliente.
   - **Cronograma de Desembolso da Fase:** aplica o fator de rateio (`fator = valor_alocado / compra.valor_total`) sobre cada parcela (`À vista` ou `Em n vezes`) da NF, garantindo que o fluxo de caixa da fase reflita exatamente sua fração real.

2. **Visão Consolidada do Cliente / Cockpit (`cliente_id`):**
   - **Repositório Único de NFs:** lista cada documento fiscal **uma única vez** (sem duplicidade), mostrando:
     - Arquivo (`04. Rep_NFs/...`), Fornecedor, Nº NF/Chave, Forma de Pagamento (`À vista` / `Em nx`), Valor Total, e badges com a distribuição entre fases (`CP: R$ 827,52 (40%) · BF: R$ 1.241,29 (60%)`).
   - **Cronograma de Desembolso Consolidado do Cliente:** soma as parcelas originais de `parcela_pagamento`, batendo centavo a centavo com a soma dos desembolsos de todas as fases.

---

## 4. Fluxo Operacional e UX Proposta

1. **Nova Área Global / Por Cliente: `Repositório de NFs` (`NfRepositoryScreen.tsx`):**
   - Acessível pelo **Cockpit** (no cabeçalho de cada Cliente / Projeto Macro) e na barra lateral.
   - **Sincronização / Indexação de Pasta (`04. Rep_NFs`):** endpoint `POST /api/v2/clientes/{cliente_id}/repositorio-nfs/scan` lê os PDFs/JPEGs da pasta documental do cliente, calcula SHA-256 para detectar duplicados (`Leroy_OUT26.pdf` vs `Leroy_18OUT26.pdf`) e lista NFs pendentes de ingestão vs já auditadas.
2. **Modal de Ingestão (`InvoiceIngestionModal.tsx`) e Editor de Split (`NfSplitModal.tsx`):**
   - Na etapa de conferência da NF:
     - Selecionar **Cliente** (pré-preenchido pela obra/contexto) e modo de alocação:
       - **100% em uma única fase** (fluxo rápido atual);
       - **Split por Valor / Percentual entre Fases** (tabela com as fases do cliente, sliders/% ou R$, botão "Dividir Igual" e validação instantânea do saldo `R$ 0,00` restante);
       - **Split por Item da NF** (coluna `Fase / Obra` em cada linha de `Itens Faturados`, com cálculo automático de frete/desconto proporcional e prévia do split resultante).
   - Em `Compras & NFs` e `Visão da Obra`, botão **"Ratear NF"** abre o `NfSplitModal` para ajustar o split a qualquer momento sem perder o histórico de parcelas.

---

## 5. Plano de Execução em Fases

| Fase | Entregável | Arquivos Principais | Critério de Aceite |
| :--- | :--- | :--- | :--- |
| **Fase 1 — Schema & Migração** | Tabelas `nf_alocacao_fase`, colunas `cliente_id`, `chave_acesso`, `arquivo_hash_sha256`, `tipo_documento` em `compra` e `projeto_id` em `item_compra` + migração automática das compras existentes (100% na fase atual). | `entities.py`, `main.py` (`ensure_schema_migrations`), `schemas.py` | Todas as compras existentes recebem 1 alocação de 100%; soma das alocações iguala `valor_total`. |
| **Fase 2 — API Repositório & Split** | Endpoints `GET /clientes/{id}/repositorio-nfs`, `POST /compras/{id}/split`, `POST /clientes/{id}/repositorio-nfs/scan`, atualização de `GET /projetos/{id}`, `GET /cockpit/distribuicao` e `GET /financeiro/compras` para ler `nf_alocacao_fase`. | `financeiro.py`, `projetos.py`, `invoice_agent.py` | Split por valor, % e por item persistidos; bloqueio de soma != 100%; dedup por chave/SHA-256. |
| **Fase 3 — UI Repositório & Modal Split** | `NfRepositoryScreen.tsx` + `NfSplitModal.tsx` + upgrade do `InvoiceIngestionModal.tsx` com seletor de fase por item e split automático. | `App.tsx`, `CockpitScreen.tsx`, `InvoiceIngestionModal.tsx`, `ExecutiveDashboardScreen.tsx`, `ExecutionScreen.tsx` | Mesma NF (`Andra_18Nov26.pdf`) aparece dividida corretamente entre `Casa Pastoral` e `Banheiro Feminino` e seu desembolso é rateado nas duas obras. |
| **Fase 4 — Carga Real `04. Rep_NFs` ICENV** | Ingestão e rateio das NFs de novembro/2026 da pasta `clientes/icenv_2026/01_Projetos_e_Especificacoes/04. Rep_NFs/` (incluindo atualização da Fase 2 para Banheiro Feminino e crédito de devolução `TelhaNorte_Devoluçao_10Nov26.pdf`). | `seed_projetos_completo.py`, `initialData.ts` | Balanço total do cliente ICENV fechado com 0 divergência entre repositório físico e PostgreSQL. |
