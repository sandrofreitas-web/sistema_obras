# Plano Arquitetural — Devolução de Materiais, Crédito em Loja e Substituição na Composição da Obra

**Data:** 28/11/2026  
**Escopo:** Sistema de Obras (WBS / Orçamento, Compras & NFs, Repositório do Cliente e Cronograma de Desembolso)  
**Caso de Referência Real (ICENV 2026):**
* Compra original: `PED-005576` (`Telha Norte_17Out_2.pdf`, `17/10/2026`, `R$ 863,54`) — `10,10 m²` Revestimento Fachada Mint (`item-pas-revestimento-mint`).
* Devolução com Crédito: `DEV-005575` (`TelhaNorte_Devoluçao_10Nov26.pdf`, `10/11/2026`, `R$ 863,54`) — devolução integral gerando crédito na loja Telhanorte.
* Substituição: `CTRL-009223` (`TelhaNorte_10Nov26.pdf`, `10/11/2026`, `R$ 1.058,00`) — `9,54 m²` Piso/Pastilha Eliane Java AG Mesh MAT 5x7 (`R$ 959,43` + frete `R$ 98,55`), coberta por `R$ 863,54` de crédito + `R$ 194,46` de complemento.

---

## 1. Diagnóstico do Sistema Atual (Gaps Identificados)

1. **Composição da Obra / WBS (`ItemProjeto` / `item_projeto`):**
   - Atualmente `ItemProjeto` (`src/frontend/src/types.ts` e `src/backend/app/models/entities.py`) não possui status de ciclo de vida (`ativo`, `devolvido`, `substituido`) nem vínculo de substituição.
   - Em `BudgetScreen.tsx`, `ExecutionScreen.tsx`, `PrintBudgetModal.tsx` e `projetos.py`, **todos** os itens de `cenarios[].itens` são somados no custo orçado (`rawTotalActive` / `plannedTotal`).
   - Como consequência, `item-pas-revestimento-mint` (`R$ 783,96` em `src/frontend/src/data/initialData.ts`) continua ativo na composição da Casa Pastoral e somando no preço orçado da obra, mesmo após ter sido devolvido.

2. **Compras, Créditos em Loja e Preço Realizado (`Compra` / `CompraReal`):**
   - A tabela `compra` possui `tipo_documento = 'compra' | 'devolucao_credito'` e `compra_origem_id`, porém ainda não existe entidade de **Carteira de Crédito em Loja** (`credito_fornecedor`) nem vínculo com a compra substituta (`credito_utilizado`).
   - Sem essa modelagem, ocorrem duas distorções:
     - O material devolvido (`PED-005576`) e a devolução (`DEV-005575`) continuam aparecendo na lista operacional de compras sem neutralização visual clara de substituição;
     - No **Cronograma de Desembolso**, `buildParcelasFromCompras` (`src/frontend/src/utils/paymentSchedule.ts`) ignora valores `<= 0`, enquanto a compra substituta (`CTRL-009223`) geraria desembolso integral de `R$ 1.058,00` somado aos `R$ 863,54` da compra original já faturada no cartão (duplicando `R$ 863,54` na projeção de caixa!).

---

## 2. Regras de Negócio Alvo

1. **Regra da Composição da Obra (Orçamento / WBS / Impressão):**
   - Um material marcado como **Devolvido** ou **Substituído** (`status_item in ('devolvido', 'substituido')`):
     - **Não entra** na composição ativa da obra (nem nas tabelas de etapas/ambientes, nem nos PDFs/listas de balcão, nem no cálculo de custo/m²);
     - **Não entra no preço** da obra (`contribuição orçada = R$ 0,00`);
     - Mantém apenas registro de auditoria oculto por padrão (acessível via filtro opcional *"Histórico de Devoluções"*).
   - O **material substituto** entra na composição em seu lugar, ligado via `substitui_item_id`.

2. **Regra do Preço Realizado e Crédito em Loja:**
   - **Devolução com Estorno:** neutraliza a compra original (`+V - V = R$ 0,00`) e cancela parcelas futuras pendentes quando estornado.
   - **Devolução com Crédito para Substituição:**
     - A compra original devolvida (`PED-005576`) recebe `status_fiscal = 'devolvida_credito'` e a devolução (`DEV-005575`) gera um **Crédito em Loja** no mesmo fornecedor e cliente (`saldo_disponivel = R$ 863,54`).
     - No custo realizado da obra, compra original + devolução somam **`R$ 0,00`** (`+863,54 - 863,54 = 0,00`).
     - Ao registrar ou vincular a compra substituta (`CTRL-009223`, `R$ 1.058,00`), o crédito de `R$ 863,54` é aplicado (`credito_utilizado = 863,54`):
       - **Valor do material na obra (Realizado):** **`R$ 1.058,00`** (exclusivamente o material substituto);
       - **Desembolso novo em caixa/cartão:** **`R$ 194,46`** (`valor_total - credito_utilizado`), mantendo a saída original de `R$ 863,54` já faturada em outubro/novembro sem duplicar caixa.

---

## 3. Plano de Implementação em Fases

### Fase A — Modelo de Dados & Migração (Backend + Types)
1. **`ItemProjeto` (`entities.py`, `main.py`, `types.ts`):**
   - Adicionar `status_item` (`'ativo' | 'devolvido' | 'substituido'`, default `'ativo'`), `substitui_item_id` (FK opcional) e `motivo_devolucao`.
2. **`Compra` (`entities.py`, `main.py`, `types.ts`):**
   - Adicionar `status_fiscal` (`'ativa' | 'devolvida_parcial' | 'devolvida_credito' | 'estornada'`), `credito_utilizado` (`Numeric(12,2) DEFAULT 0.00`).
3. **Novas Tabelas (`entities.py`):**
   - `credito_fornecedor`: `id`, `cliente_id`, `fornecedor_id`, `projeto_origem_id`, `compra_origem_id`, `compra_devolucao_id`, `valor_total`, `valor_utilizado`, `saldo_disponivel`, `status` (`'disponivel' | 'parcial' | 'utilizado' | 'cancelado'`), `observacoes`, `criado_em`.
   - `credito_aplicacao`: `id`, `credito_id`, `compra_destino_id`, `valor_aplicado`, `data_aplicacao`.

### Fase B — Lógica de Domínio & Endpoints (Backend)
1. **Novo serviço `src/backend/app/services/devolucao_service.py`:**
   - `registrar_devolucao_compra(db, compra_id, payload)`:
     - Suporta devolução total ou parcial (por valor ou por itens específicos da NF);
     - Atualiza `ItemProjeto` vinculados para `status_item = 'devolvido'` (ou `'substituido'` se já houver substituto);
     - Cria registro de `Compra` (`tipo_documento = 'devolucao_credito'`) e, quando modalidade = `'credito_loja'`, cria `CreditoFornecedor` disponível para o cliente naquele fornecedor;
     - Quando modalidade = `'estorno'`, zera/cancela parcelas pendentes correspondentes.
   - `aplicar_credito_em_compra(db, credito_id, compra_destino_id, valor_aplicado)`:
     - Valida mesmo cliente e mesmo fornecedor e `valor_aplicado <= saldo_disponivel`;
     - Grava `CreditoAplicacao`, incrementa `compra_destino.credito_utilizado`, atualiza `saldo_disponivel` do crédito e recalcula `ParcelaPagamento` da compra substituta sobre o **saldo complementar** (`valor_total - credito_utilizado`).
2. **Filtros de Composição e Realizado (`projetos.py`, `financeiro.py`, `nf_split_service.py`):**
   - `get_projeto_detalhe` e `list_itens_projeto`: excluir itens `'devolvido'` / `'substituido'` de `valor_total_estimado` e sinalizá-los via `status_item` (retornados só quando `incluir_devolvidos=true` ou marcados para exibição histórica zerada).
   - `get_projeto_compras_valor`: garantir que compra devolvida + devolução de mesmo valor resultem em `0,00` líquido, contabilizando apenas o substituto (`R$ 1.058,00`).
3. **Novos Endpoints (`financeiro.py`):**
   - `POST /api/v2/financeiro/compras/{compra_id}/devolucao`
   - `GET /api/v2/financeiro/clientes/{cliente_id}/creditos`
   - `POST /api/v2/financeiro/creditos/{credito_id}/aplicar`

### Fase C — Frontend (WBS, Compras/NFs, Créditos e Cronograma)
1. **Helper central de Composição (`src/frontend/src/utils/budgetComposition.ts`):**
   - `getActiveCompositionItems(items)` filtrando `statusItem !== 'devolvido' && statusItem !== 'substituido'`, aplicado em `BudgetScreen.tsx`, `ExecutionScreen.tsx`, `PrintBudgetModal.tsx` e `AddItemToProjectModal.tsx`.
2. **Ação na WBS (`BudgetScreen.tsx` + `WbsItemInspector.tsx`):**
   - Botão **"Marcar Devolvido / Substituir"** (tira o item da composição e do preço e permite selecionar/cadastrar o material substituto) + toggle discreto *"Exibir itens devolvidos/substituídos"* (mostrando badge riscado e `R$ 0,00` na composição).
3. **Fluxo de Devolução & Créditos em Loja (`DevolucaoCreditoModal.tsx`, `NfRepositoryScreen.tsx`, `ExecutiveDashboardScreen.tsx`, `ExecutionScreen.tsx`):**
   - Botão **"Devolver / Gerar Crédito"** em cada compra/NF.
   - Painel **"Créditos em Loja Disponíveis"** no Repositório de NFs do Cliente e na tela de Compras.
   - Seletor **"Abater Crédito em Loja"** no `InvoiceIngestionModal.tsx` e `RegisterPurchaseModal.tsx` ao lançar compra no mesmo fornecedor.
4. **Cronograma de Desembolso (`paymentSchedule.ts`):**
   - Calcular parcelas apenas sobre `valorDesembolso = Math.max(0, valorTotal - (creditoUtilizado || 0))`, e ocultar linhas de `devolucao_credito` já convertidas em `credito_loja` (evitando duplicidade ou valores negativos artificiais no fluxo mensal).

### Fase D — Saneamento do Caso Real ICENV (`PED-005576` → `DEV-005575` → `CTRL-009223`)
1. Atualizar `initialData.ts` e `seed_projetos_completo.py` / `seed_nfs_nov2026.py`:
   - `item-pas-revestimento-mint` (Revestimento Fachada Mint) marcado como `statusItem: 'substituido'`, **fora da composição e com preço `R$ 0,00`**;
   - `Piso/Pastilha Eliane Java AG Mesh MAT 5x7` (`CTRL-009223`) incluído na composição ativa em seu lugar;
   - `DEV-005575` (`R$ 863,54`) registrado como crédito gerado da `PED-005576` e aplicado integralmente sobre `CTRL-009223` (`R$ 1.058,00` = `R$ 863,54` crédito + `R$ 194,46` complemento).
2. Validação ponta a ponta: conferir que a composição da Casa Pastoral não contém mais o Mint, o preço orçado reflete somente os itens ativos, e o realizado/desembolso fecha exatamente em `R$ 1.058,00` (sem dupla contagem dos `R$ 863,54`).
