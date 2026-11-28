# 📋 Handoff Técnico: Evolução v3.2 — Repositório Único de NFs, Split Multi-Fases & Devoluções por Item

**Data:** `28/11/2026`  
**Escopo:** Evolução v3.2 do Sistema de Obras e consolidação integral das notas fiscais do cliente piloto **ICENV 2026**.  
**Ambiente Validado:** Stack Docker Dev NTFS (`obras_dev_frontend:3080`, `obras_dev_backend:8080`, `obras_dev_db:5435`).

---

## 1. Resumo das Entregas Implementadas (v3.2)

### 1.1 Condições de Pagamento & Desembolso Dinâmico
* **Arquivos:** [`PaymentConditionControl.tsx`](../src/frontend/src/components/PaymentConditionControl.tsx), [`paymentSchedule.ts`](../src/frontend/src/utils/paymentSchedule.ts), [`RegisterPurchaseModal.tsx`](../src/frontend/src/components/RegisterPurchaseModal.tsx), [`InvoiceIngestionModal.tsx`](../src/frontend/src/components/InvoiceIngestionModal.tsx), [`ExecutionScreen.tsx`](../src/frontend/src/components/ExecutionScreen.tsx).
* **Backend:** Endpoint `PATCH /api/v2/compras/{compra_id}/pagamento` recalculando os registros de `parcela_pagamento` no PostgreSQL.
* Suporte unificado a *À vista*, *Parcelado em N vezes* e modalidade `credito_loja`.

### 1.2 Repositório Único de NFs & Split Multi-Fases
* **Planos:** [`PLANO_REPOSITORIO_NFS_SPLIT.md`](../docs/PLANO_REPOSITORIO_NFS_SPLIT.md).
* **Arquivos:** [`NfRepositoryScreen.tsx`](../src/frontend/src/components/NfRepositoryScreen.tsx), [`NfSplitModal.tsx`](../src/frontend/src/components/NfSplitModal.tsx), [`nf_split_service.py`](../src/backend/app/services/nf_split_service.py).
* **Modelo de Dados (`entities.py`):** Nova tabela `nf_alocacao_fase` (`NfAlocacaoFase`) e extensões em `compra` (`cliente_id`, `projeto_macro_id`, `chave_acesso`, `arquivo_hash_sha256`, `arquivo_repositorio_path`, `tipo_documento`, `status_fiscal`, `credito_utilizado`, `compra_origem_id`).
* **Endpoints:**
  * `GET /api/v2/clientes/{cliente_id}/repositorio-nfs`
  * `POST /api/v2/clientes/{cliente_id}/repositorio-nfs/scan` (varredura SHA-256 em `04. Rep_NFs`)
  * `POST /api/v2/compras/{compra_id}/split` (`unico`, `percentual`, `valor_manual`, `por_item`)

### 1.3 Devoluções Parciais por Item, Crédito em Loja & WBS
* **Plano:** [`PLANO_DEVOLUCAO_CREDITO_SUBSTITUICAO.md`](../docs/PLANO_DEVOLUCAO_CREDITO_SUBSTITUICAO.md).
* **Arquivos:** [`DevolucaoCreditoModal.tsx`](../src/frontend/src/components/DevolucaoCreditoModal.tsx), [`devolucao_service.py`](../src/backend/app/services/devolucao_service.py), [`budgetComposition.ts`](../src/frontend/src/utils/budgetComposition.ts), [`BudgetScreen.tsx`](../src/frontend/src/components/BudgetScreen.tsx), [`WbsItemInspector.tsx`](../src/frontend/src/components/WbsItemInspector.tsx), [`PrintBudgetModal.tsx`](../src/frontend/src/components/PrintBudgetModal.tsx).
* **Modelo de Dados (`entities.py`):**
  * Novas tabelas `item_devolucao` (`ItemDevolucao`), `credito_fornecedor` (`CreditoFornecedor`) e `credito_aplicacao` (`CreditoAplicacao`).
  * Extensões em `item_projeto` (`status_item`, `substitui_item_id`, `motivo_devolucao`) e `item_compra` (`projeto_id`, `alocacao_id`, `descricao_nf`, `qtd_devolvida`, `valor_devolvido`, `status_item_compra`).
* **Regras Homologadas:**
  1. Devolução parcial por item gera crédito proporcional ao item devolvido.
  2. **Frete realizado não é estornado** no custo total da compra em devoluções parciais.
  3. **Parcelas originais da compra (`parcela_pagamento`) são preservadas intactas**; o crédito gerado torna-se forma de pagamento para novos itens.
  4. Itens na WBS marcados como `devolvido` ou `substituido` (`PATCH /api/v2/projetos/{projeto_id}/itens/{item_id}/status`) são excluídos da composição e têm subtotal zerado.
* **Endpoints:**
  * `POST /api/v2/compras/{compra_id}/devolucao`
  * `GET /api/v2/clientes/{cliente_id}/creditos`
  * `POST /api/v2/creditos/{credito_id}/aplicar`

### 1.4 Expansão Inline de Itens das Notas Fiscais
* **Componente:** [`NfItensExpandPanel.tsx`](../src/frontend/src/components/NfItensExpandPanel.tsx), integrado em [`ExecutiveDashboardScreen.tsx`](../src/frontend/src/components/ExecutiveDashboardScreen.tsx), [`ExecutionScreen.tsx`](../src/frontend/src/components/ExecutionScreen.tsx) e [`NfRepositoryScreen.tsx`](../src/frontend/src/components/NfRepositoryScreen.tsx).
* Permite abrir os itens de qualquer NF diretamente nas telas financeiras e do cockpit para consultar fase alocada, status individual e acionar *Devolver / Trocar*.

---

## 2. Consolidação Auditada do Piloto ICENV 2026 (`seed_nfs_nov2026.py`)

Estado validado no banco `obras_dev_db` após sincronização completa com os comprovantes de `04. Rep_NFs`:

| Indicador Auditado | Valor Consolidado | Observação |
| :--- | :---: | :--- |
| **Total de NFs / Documentos** | `23` | Outubro + Novembro/2026 (`scan`: `21` ingeridos, `1` duplicado `Leroy_OUT26.pdf`, `1` pendente documental) |
| **Valor Bruto em Compras** | **R$ 39.926,04** | Inclui correção de `PED-005578` para `R$ 6.636,46` e backfill de itens de Outubro/2026 |
| **Total em Devoluções (Crédito)** | **R$ 956,44** | `DEV-005575` (`R$ 863,54`) + `DEV-53813-C21` (`R$ 92,90` ref. Acabamento Docol C21 da NF `53.813`) |
| **Custo Líquido Alocado** | **R$ 38.969,60** | `0` NFs pendentes de alocação; `4` NFs rateadas entre fases (`nfs_rateadas: 4`) |
| **`OBRA-01` — Casa Pastoral** | **R$ 25.540,51** | `proj-icenv-pastoral` |
| **`OBRA-02` — Banheiro Feminino (Opção 2)** | **R$ 13.429,09** | `proj-icenv-masculino` (`R$ 25.540,51 + R$ 13.429,09 = R$ 38.969,60`) |
| **Saldo de Crédito Aberto** | **R$ 0,00** | Créditos totalmente consumidos em `CTRL-009223` (`R$ 863,54`) e `NFC-e 000097222` (`TelhaNorte_28Nov.pdf` — Crédito Loja `R$ 289,10` + Cartão `R$ 761,90`, 12 itens em qty `1,00` = `R$ 1.051,00`) |

---

## 3. Fluxo Operacional de Sincronização e Deploy

1. **Drive Canônico -> Dev NTFS:** `powershell -ExecutionPolicy Bypass -File ".\dev-sync.ps1" -Direction to-dev`
2. **Build & Saúde Verificados no Dev:** Backend Python compilando (`py_compile`), `/api/health` saudável (`healthy`) e frontend `tsc && vite build` servindo `HTTP 200` em `http://localhost:3080`.
3. **Promoção para Home Lab (`192.168.15.176`):** `git pull` no diretório da aplicação e execução de `docker compose -f docker-compose.homelab.yml up -d --build` (o startup do FastAPI executa migração aditiva automática e idempotente dos novos campos/tabelas).
