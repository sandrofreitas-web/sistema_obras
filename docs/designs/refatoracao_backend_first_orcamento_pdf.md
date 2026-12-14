# Refatoração Backend-First, Taxonomia Única, Conciliação por Fase e Relatório Executivo em PDF

*   **Author:** Sandro Almeida / Equipe Sistema de Obras
*   **Status:** Draft (Revised after EGM Review)
*   **Date:** 2026-12-14

---

## Overview

Este documento especifica a refatoração estrutural do **Sistema de Obras** para eliminar a divergência entre banco de dados e interface, unificar a taxonomia de materiais a partir do catálogo no PostgreSQL, garantir a conciliação contábil entre compras e orçamento por fase de obra e viabilizar a emissão direta do **Relatório Executivo em PDF** ao cliente em Python puro via ReportLab.

O sistema gerencia múltiplos projetos e fases de um mesmo cliente (por exemplo, as fases da obra ICENV 2026), com notas fiscais e contratos de serviços que sofrem rateio entre fases, devoluções parciais e créditos em loja. Esta refatoração substitui o modelo híbrido Offline-First PWA (`localStorage` + Service Worker + PostgreSQL) por uma arquitetura exclusivamente **backend-first**, onde toda tela, conciliação e exportação em PDF lê e escreve sobre uma única fonte de verdade no PostgreSQL (`obras_dev_db`).

---

## The Problem

Atualmente os números exibidos nas telas divergem do banco de dados e impedem a emissão de um relatório executivo padronizado ao cliente por quatro causas estruturais acumuladas:

1.  **Dois armazenamentos competindo pelo mesmo estado e modo Offline-First ativo:** o frontend carrega dados estáticos no navegador, mantém persistência paralela em `localStorage`, intercepta chamadas `/api/` via Service Worker retornando falhas sintéticas offline, dispara quatro sincronizações paralelas sem coordenação e executa fluxos inteiros que gravam apenas no navegador sem atingir o PostgreSQL. Quando o backend retorna listas vazias, a sincronização mantém registros locais antigos em memória.
2.  **Seeds recorrentes sobrescrevendo edições do gestor:** o startup do servidor executa rotinas de seed a cada reinicialização, sobrescrevendo tetos orçamentários, status financeiros e vínculos editados manualmente e reinserindo categorias legadas divergentes.
3.  **Taxonomia fragmentada e fallbacks incorretos:** cinco listas distintas convivem entre banco, frontend, classificador por palavras-chave, serviços de ingestão/IA e prompts de OCR, com nomes duplicados e ausência de classes essenciais como **Esquadrias & Vidraçaria** e **Materiais Diversos** (substituída por fallback fixo em estrutura bruta).
4.  **Lacunas de conciliação e ausência de relatório unificado em PDF:** NFs com itens detalhados rateadas por percentual/valor manual não são recuperadas proporcionalmente por fase, devoluções parciais com desconto geral deslocam saldo incorreto para ajustes, a interface bloqueia edição em itens já vinculados e o endpoint de resumo financeiro existente não consolida seleção arbitrária de fases nem exporta PDF A4 padronizado.

**Solução proposta em quatro frentes:**

*   **Frontend Backend-First:** remover completamente o modo offline (PWA Service Worker, `localStorage` de entidades, fila local e dados estáticos em runtime), adotando gerenciamento de estado assíncrono em memória sobre `/api/v2/*` com exibição explícita de erros HTTP.
*   **Taxonomia Única e Saneamento Controlado:** instituir a tabela canônica `classe_material` no PostgreSQL (11 classes ordenadas, incluindo *Esquadrias & Vidraçaria* e *Materiais Diversos* como provisão orçável e fallback padrão), proteger o boot contra sobrescritas e aplicar o saneamento único dos dados existentes via comando CLI idempotente.
*   **Conciliação Contábil e Edição Livre:** corrigir o carregamento de itens em rateios percentuais/manuais via tabela de alocação por fase, corrigir devoluções parciais e devoluções em NFs rateadas, e liberar troca de vínculo WBS, promoção para aditivo e edição de classe diretamente nos itens da NF.
*   **Relatório Executivo Unificado (JSON + PDF A4):** consolidar um agregador único no backend (ReportLab em Python puro) atendendo o painel executivo e a exportação em PDF com seleção livre de fases e alternância entre visão Executiva e Analítica Completa.

---

## Goals

*   **Fonte única da verdade no PostgreSQL:** 100% das leituras e mutações de Clientes, Projetos Macro, Fases, Ambientes, Taxonomia, Catálogo/Preços, Orçamento (WBS), Compras/NFs, Devoluções/Créditos e Serviços operam exclusivamente via API FastAPI (`/api/v2/*`), com `0` entidades de negócio persistidas em `localStorage`, interceptadas por Service Worker ou hidratadas de dados estáticos em runtime.
*   **Zero sobrescrita de dados na reinicialização do servidor:** o boot da API limita-se a migrações aditivas de schema e bootstrap inicial exclusivo para bancos vazios; reinicializar o backend nunca altera vínculos manuais, classificações, compras ou tetos editados pelo gestor.
*   **Taxonomia única de 11 classes ancorada no Catálogo:** Catálogo, WBS, Compras/NFs, ingestão inteligente, OCR e Relatórios consomem a mesma tabela `classe_material` do PostgreSQL, incluindo *Esquadrias & Vidraçaria* e *Materiais Diversos* (com 0 itens da base atual vinculados a classes divergentes das 11 classes canônicas após o saneamento).
*   **Fechamento contábil conciliado por fase e no consolidado:** para qualquer fase (ou conjunto de fases selecionadas), `Itens Vinculados + Itens Avulsos/Rateados + Ajustes (Fretes − Descontos) == Realizado Líquido das NFs na Fase` com tolerância máxima de arredondamento de `R$ 0,02`, e diferença entre ajustes calculados e `(frete rateado − desconto mantido rateado − ajuste de devolução global)` igualmente dentro de `R$ 0,02`.
*   **Edição direta de conciliação em qualquer item de NF:** o gestor pode vincular, trocar o item WBS vinculado, desvincular, promover para aditivo ou alterar a classe de qualquer item diretamente no painel expandido da NF e na aba de Conciliação.
*   **Emissão direta de Relatório Executivo em PDF (sem bloqueio):** gerar PDF A4 vetorial determinístico via ReportLab em menos de 3 segundos (para até 500 itens de WBS e 100 NFs) a partir do Resumo Executivo, permitindo selecionar 1 ou mais fases do cliente e alternar entre **Visão Executiva** e **Visão Analítica Completa**, mesmo com a obra em andamento (listando pendências e créditos em bloco explícito próprio).

---

## Non-Goals

*   **Descontinuação total do modo PWA Offline-First:** descontinuar formalmente a operação offline documentada no `README.md` (Service Worker `sw.js`, fila local de captura offline, `OfflineQueueModal` e persistência de entidades em `localStorage`).
*   Bloquear a emissão do PDF enquanto existirem itens sem vínculo WBS, compras pendentes ou parcelas a vencer.
*   Criar hierarquia de taxonomia recursiva com N níveis arbitrários ou CRUD especulativo de novas classes Nível 1 (mantém-se estrutura em 2 níveis: catálogo fixo de 11 classes em `classe_material` → `categoria`/tipo gerenciável).
*   Introduzir infraestrutura de fila assíncrona (Celery/Redis), renderizador headless (Playwright/Chromium) ou bibliotecas gráficas C (WeasyPrint) para geração de PDF.
*   Construir motor próprio de migrações versionadas dentro do ciclo de startup da API ou adicionar autenticação JWT/RBAC nesta entrega (mantida a operação em rede interna/Tailscale até entrega futura).
*   Versionar ou arquivar snapshots binários de PDF no banco de dados nesta etapa.

---

## Open Questions

*   Nenhuma questão arquitetural em aberto.

---

## Critical User Journeys (CUJs)

### CUJ 1: Persistência sem dessincronização entre telas e recarregamentos
*   **Given**: O backend FastAPI está conectado ao PostgreSQL (`obras_dev_db`) sem Service Worker interceptando chamadas e o navegador inicia com estado local limpo.
*   **When**: O gestor cria uma categoria na Taxonomia, registra um preço no Catálogo, lança uma compra manual, inclui um item previsto (inclusive em *Materiais Diversos*) no WBS ou move um item de NF entre fases e recarrega a página (`F5`).
*   **Then**: Todas as mutações são persistidas no PostgreSQL via `/api/v2/*`, o cache em memória é invalidado por chave de domínio, as telas de Orçamento, Execução e Dashboard exibem os totais atualizados e falhas HTTP exibem mensagem de erro com ação explícita para tentar novamente.

### CUJ 2: Correção de classificação e vínculo de item de NF diretamente na nota
*   **Given**: Uma NF alocada a uma fase da obra possui itens já vinculados ou pendentes no Repositório de NFs, Execução Financeira ou Dashboard.
*   **When**: O gestor expande a NF, altera o vínculo WBS ou a classe de um item (por exemplo, religando um item de esquadria para `Esquadrias & Vidraçaria` ou vinculando múltiplos itens miúdos de campo ao item previsto de `Materiais Diversos`, ou promovendo um item para aditivo).
*   **Then**: O backend valida o isolamento de fase, grava o novo vínculo/classe com trilha de auditoria, recalcula a matriz Previsto × Realizado por classe da fase e preserva a alteração após qualquer reinicialização do servidor.

### CUJ 3: Rateio percentual de NF com itens detalhados entre fases do mesmo cliente
*   **Given**: Uma NF com itens detalhados (com ou sem devolução parcial associada) é rateada por critério `percentual` ou `valor_manual` entre duas fases do mesmo cliente (ex.: 60% / 40%).
*   **When**: O gestor abre a Conciliação e o Resumo Executivo de cada uma das duas fases.
*   **Then**: Cada fase contabiliza sua fração (`fator_rateio`) dos itens e das devoluções associadas sem vínculo `item_projeto_id` ambíguo entre fases, mantendo a reconciliação por classe e ajustes dentro da tolerância de `R$ 0,02`.

### CUJ 4: Emissão do Relatório Executivo em PDF ao cliente (acompanhamento parcial ou fechamento)
*   **Given**: Um cliente possui múltiplas fases ativas com compras, rateios, devoluções/créditos e serviços contratados/pagos — inclusive com itens pendentes de compra ou vínculo.
*   **When**: No Resumo Executivo, o gestor seleciona livremente 1 ou mais fases, alterna entre **Visão Executiva** ou **Visão Analítica Completa** e aciona o download do PDF.
*   **Then**: O backend gera um PDF A4 vetorial via ReportLab sem bloqueio por pendências, contendo cabeçalho institucional com data e status (*Parcial* ou *Fechamento*), sumário Previsto × Realizado, matriz por classe da taxonomia única, relação deduplicada de NFs (com rateios/devoluções), quadro de serviços classificados e bloco explícito de pendências e créditos com totais idênticos aos da tela.

---

## Technical Plan (Architecture)

**Glossário mínimo do domínio:** neste sistema, um **Cliente** agrupa um ou mais **Projetos Macro** (obras), compostos por registros de **Projeto** que representam **fases independentes de execução e orçamento** (ex.: `OBRA-01`, `OBRA-02`, `OBRA-03`). Dentro de cada fase, **Cenários** representam alternativas de especificação WBS, o **Teto (`orcamento_teto`)** define o limite financeiro macro frente ao **WBS Ativo** (soma calculada dos itens previstos), e documentos prefixados com **`OV` / `PED`** identificam pedidos de fornecedor tratados como referência de compra junto às NFs.

### 1. Visão Geral da Arquitetura Backend-First

Toda leitura e escrita passa exclusivamente pela API FastAPI (`/api/v2/*`) sobre o PostgreSQL (`obras_dev_db`). O frontend remove completamente Service Worker, `localStorage` de domínio e cargas estáticas em runtime, utilizando cache efêmero em memória (`@tanstack/react-query`) com invalidação determinística. O Relatório Executivo exibido no painel e o PDF baixado ao cliente compartilham exatamente o mesmo agregador no backend.

```text
+-------------------------------------------------------------------+
| Frontend (React 18 + TypeScript + @tanstack/react-query)          |
|  - sessionStorage: apenas activeClienteId, activeProjectId,       |
|                    currentTab (sem sw.js / sem localStorage)      |
|  - apiService.ts: apiFetch<T>() + apiDownloadBlob() -> ApiError   |
|  - Telas: Cockpit, Projetos, Orçamento, Execução, NFs, Serviços,  |
|           Catálogo, Taxonomia, Dashboard Executivo + Export PDF   |
+---------------------------------+---------------------------------+
                                  | HTTP JSON / PDF Stream (/api/v2/*)
                                  v
+-------------------------------------------------------------------+
| FastAPI Backend (src/backend/app)                                 |
|  Routers: projetos | financeiro | servicos | suprimentos |        |
|           impressoes (WBS) | relatorios (Executivo JSON & PDF)    |
|  Services:                                                        |
|   - taxonomia_service.py     (classe_material + categoria CRUD)   |
|   - orcamento_sync_service.py (conciliação via alocação + N:1)    |
|   - nf_split_service.py      (rateio 4 modos + trava cross-phase) |
|   - devolucao_service.py     (devoluções parciais/split + crédito)|
|   - servico_service.py       (contratos + medições + rateios)     |
|   - relatorio_executivo_service.py (JSON canônico fase/multi-fase)|
|   - relatorio_pdf_builder.py (PDF A4 vetorial em Python puro)     |
+---------------------------------+---------------------------------+
                                  | SQLAlchemy 2.0
                                  v
+-------------------------------------------------------------------+
| PostgreSQL 16 (obras_dev_db) — Única Fonte da Verdade             |
|  classe_material -> categoria -> material -> preco_captura        |
|  cliente -> projeto_macro -> projeto (fase) -> ambiente/cenario   |
|  item_projeto <-> item_compra <-> compra <-> nf_alocacao_fase     |
|  servico_mao_obra <-> servico_alocacao_fase / pagamento_mao_obra  |
|  migracao_aplicada (controle de execução única CLI)               |
+-------------------------------------------------------------------+
```

---

### 2. Modelo de Dados, Taxonomia Única e Saneamento Controlado

#### 2.1 Entidades aditivas e fonte única da taxonomia
*   **`classe_material`:** catálogo canônico fixo de Nível 1 com **11 classes ordenadas** por sequência construtiva:
    1. `Caçambas & Serviços Preliminares`
    2. `Bruto / Estrutura`
    3. `Hidráulica`
    4. `Elétrica`
    5. `Revestimento`
    6. `Gesso & Drywall`
    7. `Esquadrias & Vidraçaria` *(nova: venezianas, janelas, portas, batentes, fechaduras, box, vidros, espelhos)*
    8. `Louças & Metais`
    9. `Marmoraria & Divisórias`
    10. `Pintura`
    11. `Materiais Diversos` *(nova, sinalizada como classe padrão de fallback e provisão orçável desde o início da obra)*
*   **`migracao_aplicada`:** tabela simples de registro (`codigo` PK, timestamp e resumo auditável JSON) para garantir idempotência do script de saneamento único.
*   **Chave estrangeira `classe_id` como fonte primária (sem dual-write complexo):** adicionar `classe_id` (FK → `classe_material.id`) em `categoria`, `item_projeto` e `item_compra`, além do atributo opcional `categoria.subgrupo` (agrupamento visual dentro do Nível 2, preservando estritamente a hierarquia em 2 níveis).
    *   As leituras da API passam a derivar o nome da classe a partir de `classe_id` em `classe_material` (usando a coluna de texto legada apenas como fallback enquanto `classe_id` for nulo), evitando manutenção de cascatas de renomeação multi-tabela.

#### 2.2 Boot protegido contra sobrescritas e saneamento único via CLI
*   **Startup da API (`lifespan`):** executa apenas criação de tabelas ausentes, DDL aditivo idempotente de schema, preenchimento de `classe_material` somente se a tabela estiver vazia e chamada às rotinas de seed **exclusivamente** quando o banco estiver vazio (sem projetos e sem usuários), removendo totalmente a chamada automática a `seed_conciliacao_icenv`.
*   **Saneamento único via CLI explícito (`m001_taxonomia_unica_e_saneamento_icenv`):** em vez de construir um motor de migrações dentro do startup HTTP, o saneamento único dos dados existentes é executado explicitamente via módulo CLI antes da subida pós-deploy, protegido contra reexecução por registro na tabela `migracao_aplicada`. O saneamento:
    1. Popula `classe_material` (11 classes) e deduplica categorias legadas com aliases inconsistentes, criando categorias iniciais para `Esquadrias & Vidraçaria` e `Materiais Diversos`;
    2. Reclassifica itens WBS e de compra com vínculo incorreto (ex.: venezianas/esquadrias/box/vitrôs → `Esquadrias & Vidraçaria`; massa acrílica → `Pintura`), normaliza nomes legados nas tabelas operacionais e preenche `classe_id` de todos os registros existentes (com no-op seguro caso registros de uma base específica estejam ausentes);
    3. Atualiza também os dicionários de palavras-chave, serviços de ingestão de NF, dimensionamento IA e prompts de OCR para consumir a tabela canônica `classe_material` e o fallback em `Materiais Diversos`.

---

### 3. Regras Contábeis de Conciliação, Rateio Percentual e Devoluções

#### 3.1 Carregamento unificado por critério de alocação da NF
Para cada `Compra` alocada à fase selecionada (`NfAlocacaoFase` ou alocação legada única quando não houver registro de split, excluindo documentos `devolucao_credito` do somatório bruto antes da consolidação líquida):
*   Define-se **`realizado_liquido_fase_nf`** da fase como a soma do `valor_alocado` das NFs na fase menos o `valor_alocado` dos respectivos documentos `devolucao_credito` atribuídos à fase.
*   **Alocação direta (`unico` ou `por_item`, ou alocação única com `len == 1`):** participam da fase os itens de compra cujo `projeto_id` pertence à fase (`fator_rateio = 1.0`). Esses itens permitem vínculo `N:1` a qualquer item WBS da mesma fase — incluindo vincular múltiplos itens miúdos de compra a um item previsto na classe *Materiais Diversos* criado manualmente pelo gestor.
*   **Rateio proporcional entre múltiplas fases (`percentual` ou `valor_manual` com mais de 1 alocação):** a consulta de conciliação da fase obtém os itens através da relação de alocação (`NfAlocacaoFase -> Compra -> ItemCompra`), calcula `fator_rateio = valor_alocado_fase / valor_total_nf` (guarda de divisão zero quando `valor_total_nf <= 0` retornando `0.0`), aplica distribuição determinística do resto de centavos entre as fases para preservar a soma total e contabiliza os itens como **`itens_rateados`** na sua classe (sem `item_projeto_id` ambíguo). Ao converter uma NF para rateio percentual/manual multi-fase, vínculos WBS anteriores são limpos com trilha de auditoria.

#### 3.2 Devoluções parciais, globais e créditos em loja
*   **Base do item após devolução parcial:** para cada item mantido parcial ou integralmente, a apuração líquida é proporcional à quantidade líquida restante multiplicada pelo preço unitário real bruto registrado no item, zerando o item quando devolvido por completo. Assim, o desconto proporcional da parcela devolvida é abatido no documento de `devolucao_credito`, enquanto o desconto proporcional da parcela mantida permanece corretamente refletido na linha de ajustes de frete/desconto.
*   **Espelhamento de devolução em NFs rateadas e devoluções globais:** quando uma devolução incide sobre NF sob rateio `percentual` ou `valor_manual`, o documento `devolucao_credito` herda exatamente as mesmas proporções de alocação entre fases (evitando que 100% do abatimento caia em uma única fase). Eventuais devoluções globais por valor (sem quantidade por item informada) entram explicitamente como ajuste de devolução rateado.
*   **Verificação contábil não tautológica:** a linha de ajustes (`ajustes_frete_desconto_rateio`) deve fechar com `(frete_rateado - desconto_mantido_rateado - ajuste_devolucao_global_rateado)` dentro da tolerância de arredondamento de `R$ 0,02`, garantindo que `Vinculados + Avulsos + Rateados + Ajustes == realizado_liquido_fase_nf` sem ocultar divergências de itens ou devoluções.

#### 3.3 Precedência na edição livre de vínculo e classe na NF
*   O endpoint `PATCH /api/v2/financeiro/itens-compra/{item_compra_id}/vincular-wbs` libera alteração de `item_projeto_id` (vincular, trocar ou desvincular enviando `null`) e `classe_id` inclusive em itens já vinculados, com uma regra única de precedência:
    1. Se `classe_id` for informado explicitamente no payload, ele prevalece no `ItemCompra` (sem mutar o `ItemProjeto` vinculado);
    2. Se `classe_id` for omitido e `item_projeto_id` for informado (não nulo), o `ItemCompra` herda o `classe_id` do `ItemProjeto`;
    3. Se `item_projeto_id` for enviado como `null` e `classe_id` for omitido, mantém-se o `classe_id` atual do `ItemCompra`.
*   Toda alteração grava trilha em `RegistroAuditoria` com estado anterior e posterior.

---

### 4. Contratos de API (Backend `/api/v2`)

#### 4.1 Taxonomia & Catálogo (`suprimentos.py`)
*   `GET /api/v2/suprimentos/taxonomia/arvore`: retorna as 11 classes ordenadas de `classe_material` com suas `categorias` (`id`, `subgrupo`, `tipo`, `unidade_padrao`, `fator_embalagem_padrao`). Mantém `GET /api/v2/suprimentos/taxonomia` compatível.
*   `POST /api/v2/suprimentos/taxonomia/categorias` | `PUT /api/v2/suprimentos/taxonomia/categorias/{id}` | `DELETE /api/v2/suprimentos/taxonomia/categorias/{id}` (retorna `HTTP 409 Conflict` se houver materiais referenciando a categoria).
*   `POST /api/v2/suprimentos/materiais` | `PUT /api/v2/suprimentos/materiais/{id}` | `DELETE /api/v2/suprimentos/materiais/{id}` (`HTTP 409 Conflict` se referenciado em itens de orçamento ou compra).
*   Reutilizar e estender `POST /api/v2/suprimentos/captura/salvar` (e enriquecer `GET /api/v2/suprimentos/materiais` com `classe_id`, `classe_nome`, `subgrupo` e `historico_precos`) para persistir capturas de preço diretamente do `MaterialDetailModal` (além da captura OCR), aceitando campos opcionais de embalagem, cobertura, observações e loja/fornecedor.
*   `POST /api/v2/suprimentos/fornecedores` | `PUT /api/v2/suprimentos/fornecedores/{id}`.
*   Remover `POST /api/v2/suprimentos/captura/sincronizar-lote` (fluxo offline descontinuado) e expor também `/api/v2/ocr-tag` consumindo `classe_material`.

#### 4.2 Projetos (`projetos.py`)
*   `POST /api/v2/projetos`: aceitar `ambientes` e `etapas` opcionais na criação atômica da fase, retornando também o `cenario_id` criado pelo servidor para uso imediato do frontend.
*   `ItemProjetoCreateIn` e `ItemProjetoUpdateIn` (em `projetos.py`): aceitar `classe_id` opcional mantendo preenchimento automático pela categoria/classe canônica.
*   Remover o endpoint legado `PUT /api/v2/projetos/{projeto_id}/servicos-sync` após a transição do frontend no Estágio 2, mantendo `orcamento_mao_obra` editável via `PUT /api/v2/projetos/{projeto_id}` (ou apurado dinamicamente pelos contratos em `servico_service.py`).

#### 4.3 Relatório Executivo Unificado & PDF (`relatorio_executivo_service.py` + `impressoes.py` + `router.py`)
*   Substituir funcionalmente o endpoint legado `GET /api/v2/relatorios/executivo-financeiro` (mantido apenas como alias depreciado sobre o mesmo serviço durante a transição) pelas rotas canônicas montadas uma única vez sob `/api/v2/relatorios` (sem duplicação sob `/impressoes`):
*   **Endpoint JSON:** `GET /api/v2/relatorios/executivo`
    *   Parâmetros: `cliente_id`, `projeto_ids` (CSV de IDs de fases), `visao` (`executiva` | `analitica`, padrão `executiva`).
    *   Validação de escopo: ao menos `cliente_id` ou `projeto_ids` deve ser fornecido (`HTTP 400` se ambos omitidos ou se `projeto_ids` misturar fases de clientes distintos; `HTTP 404` se fase inexistente).
    *   Estrutura e regras contábeis canônicas:
        *   `cabecalho`: cliente, projeto(s) macro, fases selecionadas, data/hora (`America/Sao_Paulo`), `responsavel_tecnico` (da fase ou lista deduplicada no multi-fase) e `status_relatorio` (`"PARCIAL"` se houver itens WBS pendentes de compra/fechamento, `itens_avulsos` sem vínculo WBS ou saldo de serviços a pagar; `"FECHAMENTO"` caso contrário — **excluindo `itens_rateados`** da trava de vínculo WBS, pois rateio percentual não possui vínculo WBS individual).
        *   `sumario_executivo`: `materiais_orcado_teto`, `materiais_wbs_ativo`, `materiais_realizado_liquido`, `servicos_orcado_teto`, `servicos_contratado`, `servicos_pago`, `servicos_saldo_pagar`, `total_orcado_global = materiais_orcado_teto + servicos_orcado_teto`, `total_realizado_comprometido = materiais_realizado_liquido + servicos_contratado`, `saldo_global = total_orcado_global - total_realizado_comprometido`, `desvio_pct` e `avanco_fisico_medio` (média ponderada pelo teto das fases selecionadas, com fallback para média simples se os tetos forem zero). Percentual de contingência/BDI (`contingencia_percent`) é persistido na fase mas **não** distorce os realizados/orçados líquidos das tabelas do relatório (exibido apenas de forma informativa opcional no cabeçalho).
        *   `por_fase[]`, `por_classe[]` (ordenada por `classe_material.ordem`, somando vinculados + avulsos + rateados e linha de ajustes), `notas_fiscais[]` (deduplicada com valor alocado ao escopo), `servicos[]` (contratado/pago/saldo no escopo), `pendencias_e_ressalvas` (separando `itens_avulsos` pendentes de WBS vs `itens_rateados`, créditos em loja do `cliente_id` com identificação de escopo de cliente, WBS pendentes e `parcelas_futuras` rateadas pelo fator da fase) e `detalhamento_analitico` (quando `visao == 'analitica'`).
*   **Endpoint PDF:** `GET /api/v2/relatorios/executivo/pdf` — mesmos parâmetros e sem qualquer bloqueio por pendências; gera A4 retrato vetorial via **ReportLab** em Python puro com cabeçalho institucional, tabelas contábeis repetindo cabeçalho entre páginas e rodapé `Página X de Y`.

#### 4.4 Financeiro & Serviços (Contratos Existentes e Ajustes — `financeiro.py` + `servicos.py`)
*   `PATCH /api/v2/financeiro/itens-compra/{item_compra_id}/vincular-wbs`: aceita `{ item_projeto_id?, classe_id? }` sob a regra de precedência da Seção 3.3.
*   Reutilizar `POST /api/v2/financeiro/itens-compra/{item_compra_id}/promover-wbs` para promover item avulso em aditivo WBS na própria fase, estendendo seu payload para aceitar `classe_id` opcional.
*   Persistir compras manuais via `POST /api/v2/financeiro/compras` e propagar `classe_id` na serialização e confirmação de ingestão de compras; consumir as rotas existentes de `/api/v2/servicos/*` para medições e rateios de mão de obra.

---

### 5. Arquitetura Frontend Backend-First (`@tanstack/react-query`)

*   **Camada HTTP (`apiService.ts`):** wrapper central `apiFetch<T>()` (tratando `204 No Content`, extração de `detail` JSON/texto e lançamento de `ApiError`) e `apiDownloadBlob()` para download binário do PDF; eliminar todos os `catch { return []; }` silenciosos e quaisquer chamadas `fetch` diretas fora do cliente central.
*   **Cache em memória e invalidação:** envolver a aplicação no provedor do React Query com re-tentativas limitadas a falhas `5xx`/rede e hooks consolidados em torno do payload composto de `GET /api/v2/projetos/{id}` (evitando disparar múltiplas chamadas duplicadas para detalhes, conciliação, compras e serviços de uma mesma fase), além de queries específicas para portfólio, repositório de NFs por cliente, taxonomia, catálogo e relatório executivo.
*   **Remoção de estado offline:** deletar Service Worker (`sw.js`), `storageService.ts`, `OfflineQueueModal.tsx` e `initialData.ts` em runtime, mantendo apenas `uiSession.ts` sobre `sessionStorage` para lembrar cliente, fase e aba ativos (`activeClienteId`, `activeProjectId`, `currentTab`).
*   **Telas e controles atualizados:**
    *   Exibir banner global ou alerta contextual com ação de tentar novamente sempre que ocorrer `ApiError`.
    *   Conectar todas as telas e modais operacionais ao backend (`TaxonomyModal`, `CatalogScreen`, `MaterialDetailModal`, `RegisterPurchaseModal`, `AddItemToProjectModal`, `NewProjectModal`, `ProjectsScreen`, `SuppliersScreen`, `BudgetScreen` incluindo o seletor de aditivo WBS e BDI, `NfRepositoryScreen`, `ExecutionScreen`, `MobileCanteiroScreen`, `InvoiceIngestionModal`).
    *   Manter `PrintBudgetModal.tsx` restrito à impressão rápida da grade WBS por ambiente (alimentado por props do backend, sem `storageService`).
    *   Em `NfItensExpandPanel.tsx`: habilitar edição inline (vincular, trocar item WBS, desvincular, promover para aditivo ou alterar classe) tanto para itens pendentes quanto para itens já vinculados.
    *   Em `ExecutiveDashboardScreen.tsx`: respeitar claramente o escopo da fase ativa (com alternância opcional para consolidar fases) consumindo `/api/v2/relatorios/executivo`, e incluir o painel **"Exportar Relatório Executivo (PDF)"** com seleção multi-fase e alternância **Visão Executiva / Visão Analítica Completa**.

---

## Alternatives Considered

### 1. Geração de PDF do Relatório Executivo

#### Alternative A: Expandir `PrintBudgetModal.tsx` usando `window.print()` no navegador
*   **Pros**: Zero novas bibliotecas no backend ou no Docker; reutiliza componentes React já existentes.
*   **Cons**: O arquivo gerado varia conforme navegador, sistema operacional e margens locais do usuário; pode imprimir URLs e cabeçalhos do browser; quebra tabelas contábeis no meio de linhas sem repetição confiável de `<thead>`; não garante que o PDF entregue ao cliente coincida com o cálculo do servidor.
*   **Reason for Rejection**: Prestação de contas financeira ao cliente exige documento A4 vetorial reprodutível, baixável diretamente e derivado da mesma fonte de cálculo do backend.

#### Alternative B: Renderização via Playwright / Headless Chromium no container FastAPI
*   **Pros**: Renderiza HTML/CSS moderno com fidelidade total de layout.
*   **Cons**: Adiciona 400–600 MB à imagem Docker e alto consumo de memória RAM no ambiente HomeLab, além de risco de processos órfãos de navegador para um relatório tabular.
*   **Reason for Rejection**: Custo de infraestrutura e manutenção desproporcional ao requisito.

#### Alternative C: WeasyPrint (HTML/CSS para PDF) no backend FastAPI
*   **Pros**: Permite escrever layout em templates Jinja2/HTML/CSS com `@page` e numeração de página.
*   **Cons**: Requer ~80 MB de bibliotecas nativas C (`libpango`, `libcairo2`, `gdk-pixbuf`) instaladas via `apt-get` na imagem `python:3.12-slim`.
*   **Reason for Rejection**: Decisão por manter a imagem backend restrita a dependências Python puras, adotando **ReportLab** (~15 MB, zero dependências C extras).

---

### 2. Modelagem da Taxonomia Única e Migrações

#### Alternative D: Manter strings livres sincronizadas manualmente entre backend e frontend
*   **Pros**: Nenhuma alteração de schema no PostgreSQL.
*   **Cons**: Qualquer edição em `TaxonomyModal` ou nova palavra-chave volta a divergir das listas de ordenação, do classificador e do relatório.
*   **Reason for Rejection**: É exatamente a causa atual das cinco taxonomias divergentes.

#### Alternative E: Árvore recursiva de taxonomia com N níveis (`parent_id`)
*   **Pros**: Suporta profundidade arbitrária de subgrupos.
*   **Cons**: Complica consultas de agregação por grupo no orçamento e no PDF e exige refatoração desnecessária das relações de `categoria` e `material.categoria_id` já populadas em `obras_dev_db`.
*   **Reason for Rejection**: Complexidade acima do necessário para obras civis; dois níveis (`classe_material` → `categoria`/tipo, com `subgrupo` opcional como agrupamento visual) atendem catálogo, orçamento e relatório preservando compatibilidade.

---

### 3. Gerenciamento de Estado no Frontend sem `localStorage`

#### Alternative F: Manter `useState` centralizado em `App.tsx` com contadores `*RefreshKey`
*   **Pros**: Evita adicionar uma dependência em `package.json`.
*   **Cons**: Mantém prop drilling em mais de 20 componentes, não cancela requisições obsoletas durante troca rápida de fase, força re-fetches manuais duplicados após cada mutação e facilita divergência entre telas abertas.
*   **Reason for Rejection**: `@tanstack/react-query` (~13 KB gzip) resolve deduplicação, cancelamento, estados de erro/retry e invalidação atômica por chave eliminando o código de sincronização manual em `App.tsx`.

---

### 4. Controle de Itens Extras e Rateio Percentual

#### Alternative G: Criar motor paralelo de "Verba de Contingência" fora do WBS para itens extras
*   **Pros**: Separa contabilmente os extras em uma tabela independente do orçamento base.
*   **Cons**: Duplica lógica de cálculo de orçamento, impede reaproveitar o vínculo nativo `ItemCompra.item_projeto_id` e dificulta a exibição unificada por classe no PDF.
*   **Reason for Rejection**: Tratar **Materiais Diversos** como classe canônica prevista opcionalmente no WBS e com vínculo `N:1` resolve o problema sem novas tabelas nem motor paralelo.

#### Alternative H: Proibir split `percentual` ou `valor_manual` em NFs que possuam `ItemCompra`
*   **Pros**: Força todo rateio a ser discriminado item a item (`por_item`).
*   **Cons**: Cria atrito operacional quando o gestor precisa ratear uma NF mista ou de insumos comuns entre duas fases sem discriminar linha por linha no ato.
*   **Reason for Rejection**: Permitir rateio percentual/manual aplicando `fator_rateio` proporcional aos itens em `get_conciliacao_fase` (e limpando `item_projeto_id` ambíguo) preserva a flexibilidade operacional mantendo o fechamento contábil dentro da tolerância de `R$ 0,02`.

---

## Non-Functional Requirements

*   **Integridade de Dados & Rollout Seguro (`obras_dev_db`):**
    *   Todas as mudanças de schema (`classe_material`, `migracao_aplicada`, colunas `classe_id`/`subgrupo` e campos opcionais de embalagem em `preco_captura`) são aditivas, sem remoção destrutiva de colunas durante a migração.
    *   Antes de executar `m001_taxonomia_unica_e_saneamento_icenv` em `obras_dev_db`, gerar backup lógico (`pg_dump`) para possibilitar rollback caso seja necessário desfazer o saneamento.
    *   `m001` registra o delta antes/depois em `migracao_aplicada` e executa uma única vez; reinícios futuros do container nunca alteram vínculos ou tetos editados manualmente.
*   **Desempenho & Tamanho da Imagem Docker:**
    *   Adicionar apenas `reportlab>=4.2.0` em `requirements.txt` (sem novos pacotes `apt-get` no `Dockerfile`) e `@tanstack/react-query` no frontend.
    *   Geração do PDF A4 em memória com tempo alvo `< 3s` para obras de até 500 itens de WBS e 100 NFs.
    *   Eliminar consultas N+1 em todas as leituras de portfólio, conciliação por fase, serviços alocados, catálogo e relatórios consolidados via pré-carregamento em lote para manter latência de navegação `< 300ms`.
*   **Observabilidade & Tratamento de Erros:**
    *   Toda troca de vínculo WBS, mudança de classe, promoção para aditivo, split de NF e sincronização de teto grava entrada em `RegistroAuditoria`.
    *   Falhas de rede ou respostas HTTP `4xx/5xx` devem ser exibidas explicitamente na interface (com mensagem `detail` do backend e ação para tentar novamente), nunca mascaradas com fallbacks silenciosos.

---

## Risks & Mitigations

*   **Falha parcial durante saneamento `m001`:** mitigada executando toda a migração em transação única (rollback automático em erro antes de gravar `migracao_aplicada`) precedida de backup lógico `pg_dump` de `obras_dev_db`.
*   **Concorrência em mutações financeiras (split, devolução parcial, consumo de crédito):** mitigada usando bloqueio pessimista em banco nas mutações críticas sobre alocações de NF, devoluções e saldo de crédito para evitar dupla contagem ou saldo negativo.
*   **Fronteira de segurança em ambiente interno sem RBAC:** enquanto autenticação JWT/RBAC permanece fora desta entrega, o backend restringe CORS via variável de configuração, exige validação de pertencimento de todas as fases selecionadas ao mesmo `cliente_id` nos relatórios (bloqueando mistura cross-cliente) e registra trilha de auditoria nas edições.
*   **Falha de parser XML ou bloqueio do event loop na geração de PDF:** mitigada sanitizando todos os textos dinâmicos (fornecedores, descrições de NF, observações) contra caracteres especiais `<`, `>`, `&` antes de alimentar parágrafos do ReportLab e executando a rota síncrona do PDF no pool de threads do FastAPI para não travar outras requisições sob carga ou em relatórios extensos.

---

## Future Improvements

*   Migrar gestão de schema aditivo (`ensure_schema_migrations`) para **Alembic** caso o sistema passe a operar múltiplos ambientes gerenciados com rollback versionado de DDL.
*   Adicionar autenticação de usuários (JWT / RBAC) para distinguir perfil gestor/arquiteto (leitura e escrita) de perfil cliente/auditor (leitura e download de relatórios).
*   Suportar envio automático do Relatório Executivo em PDF por e-mail/WhatsApp ou assinatura eletrônica ao final de cada medição semanal.
*   Incorporar comparativo histórico de preços de fornecedores (`preco_captura`) nas recomendações de substituição durante o vínculo WBS.

---

## Detailed Implementation Plan

O plano executa em **3 estágios sequenciais** preservando `obras_dev_db` e removendo a persistência offline sem interromper o uso entre entregas.

### Passo 0 — Pré-Requisito Operacional de Banco (Backup e Rollback)

*   Antes de aplicar o Estágio 1 em `obras_dev_db`, executar backup lógico completo com `pg_dump -Fc` para arquivo datado de contingência (`obras_dev_pre_m001.dump`), mantendo o procedimento de restauração (`pg_restore --clean --if-exists`) pronto caso seja necessário reverter o saneamento `m001`.

### Especificações Fechadas de Dados, Contratos e PDF (Zero-Decision)

#### A. Catálogo Canônico Inicial de `classe_material` e `m001`
*   **Tabela `classe_material` (`id SERIAL PK`, `nome VARCHAR(80) UNIQUE NOT NULL`, `slug VARCHAR(80) UNIQUE NOT NULL`, `ordem INTEGER NOT NULL`, `icone VARCHAR(40) NULL`, `eh_diversos BOOLEAN NOT NULL DEFAULT FALSE`, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `criado_em TIMESTAMP`):**
    *   `ordem 10`: `Caçambas & Serviços Preliminares` (`cacambas-servicos-preliminares`, ícone `truck`, `eh_diversos=FALSE`)
    *   `ordem 20`: `Bruto / Estrutura` (`bruto-estrutura`, ícone `layers`, `eh_diversos=FALSE`)
    *   `ordem 30`: `Hidráulica` (`hidraulica`, ícone `droplets`, `eh_diversos=FALSE`)
    *   `ordem 40`: `Elétrica` (`eletrica`, ícone `zap`, `eh_diversos=FALSE`)
    *   `ordem 50`: `Revestimento` (`revestimento`, ícone `grid`, `eh_diversos=FALSE`)
    *   `ordem 60`: `Gesso & Drywall` (`gesso-drywall`, ícone `panel-top`, `eh_diversos=FALSE`)
    *   `ordem 70`: `Esquadrias & Vidraçaria` (`esquadrias-vidracaria`, ícone `door-open`, `eh_diversos=FALSE`)
    *   `ordem 80`: `Louças & Metais` (`loucas-metais`, ícone `bath`, `eh_diversos=FALSE`)
    *   `ordem 90`: `Marmoraria & Divisórias` (`marmoraria-divisorias`, ícone `square`, `eh_diversos=FALSE`)
    *   `ordem 100`: `Pintura` (`pintura`, ícone `paint-bucket`, `eh_diversos=FALSE`)
    *   `ordem 110`: `Materiais Diversos` (`materiais-diversos`, ícone `package`, `eh_diversos=TRUE`)
*   **Categorias iniciais obrigatórias para as 2 classes novas em `m001`:**
    *   Para `Esquadrias & Vidraçaria`: (`subgrupo: "Esquadrias"`, `tipo: "Janelas e Venezianas"`, `un`, `1`); (`subgrupo: "Esquadrias"`, `tipo: "Portas, Batentes e Ferragens"`, `un`, `1`); (`subgrupo: "Vidraçaria"`, `tipo: "Box Temperado e Espelhos"`, `m2`, `1`).
    *   Para `Materiais Diversos`: (`subgrupo: "Diversos"`, `tipo: "Insumos Diversos de Obra"`, `un`, `1`); (`subgrupo: "Consumíveis"`, `tipo: "Consumíveis, Lixas e Fixação"`, `un`, `1`).
*   **Regras de deduplicação, FKs e saneamento ICENV em `m001`:**
    *   Aliases de classe (`Revestimentos` → `Revestimento`; `Forro & Gesso` / `Gesso & Forro` → `Gesso & Drywall`; `Marmoraria` → `Marmoraria & Divisórias`; `Caçambas & Infra` / `Caçambas & Serviços` → `Caçambas & Serviços Preliminares`; `Estrutura / Alvenaria` → `Bruto / Estrutura`). Caso a normalização gere pares `(classe_id, tipo)` duplicados em `categoria`, manter o menor `id`, reapontar todos os `material.categoria_id` vinculados às duplicatas e remover as linhas redundantes.
    *   Normalizar também `item_projeto.classe_nome` e `item_compra.classe_classificacao` com os mesmos aliases antes de popular `classe_id`.
    *   Saneamento específico ICENV (protegido por verificação prévia de existência para no-op seguro em bancos limpos): reclassificar `item-pas-venezianas-dormitorio` para `Esquadrias & Vidraçaria` e religar o `ItemCompra` da `OV-1918242567` (Sodimac) de `item-pas-13` para `item-pas-venezianas-dormitorio`; desvincular os 2 `ItemCompra` de `Massa Acrílica Coral` (`NFC-e 40.956` e `NFC-e 9401/88658`) de `item-pas-6`, atribuindo `Pintura`; reclassificar `NF-e 002.366`, `PED-005578` (vitrô) e `NF 000.000.190` (box temperado) para `Esquadrias & Vidraçaria`.
    *   Políticas de FK e índices em `entities.py`: `categoria.classe_id` com `ON DELETE RESTRICT` + índice; `item_projeto.classe_id` e `item_compra.classe_id` com `ON DELETE SET NULL` + índice; e índice único parcial/funcional em `classe_material(eh_diversos)` garantindo exatamente 1 classe padrão.

#### B. Contratos Pydantic, ReportLab PDF, Auditoria e Cache React Query
*   **Schemas em `projetos.py` (`ProjetoCreateIn` / `ItemProjetoCreateIn` / `ItemProjetoUpdateIn`):** incluir `ambientes: Optional[List[AmbienteCreateIn]]` (`nome`, `area_m2`, `pe_direito_m`, `observacoes`) e `etapas: Optional[List[EtapaCreateIn]]` (`ordem`, `nome`, `status`, `progresso_pct`) em `ProjetoCreateIn`, retornando `cenario_id` no JSON criado; adicionar `classe_id: Optional[int]` em `ItemProjetoCreateIn`/`ItemProjetoUpdateIn`.
*   **Schemas em `schemas.py`:** `CategoriaIn/Out` (`classe_id`, `subgrupo`, `tipo`, `unidade_padrao`, `fator_embalagem_padrao`), `MaterialCreateIn/UpdateIn`, `CapturaCompletaIn` estendida (`material_id?`, `fornecedor_id?`, `loja?`, `preco_por_embalagem?`, `cobertura_por_embalagem?`, `observacoes?`), `CompraManualCreateIn` (`projeto_id`, `fornecedor_id`, `numero_nf`, `data_compra`, `valor_total`, `forma_pagamento`, `itens[]`), `PromoverItemCompraWbsIn` (adicionar `classe_id?`, fallback `eh_diversos = TRUE`), `VincularWbsPatchIn` (`item_projeto_id: Optional[str] = None`, `classe_id: Optional[int] = None`) e `RelatorioExecutivoOut` completo (`cabecalho`, `sumario_executivo`, `por_fase[]`, `por_classe[]`, `notas_fiscais[]`, `servicos[]`, `pendencias_e_ressalvas`, `detalhamento_analitico?`).
*   **ReportLab PDF (`relatorio_pdf_builder.py`):**
    *   Registrar fonte TTF com suporte UTF-8 completo (`DejaVuSans` / `DejaVuSans-Bold` via `pdfmetrics.registerFont` usando caminho da fonte empacotada no módulo ou pacote do sistema) e escapar strings de entrada via `xml.sax.saxutils.escape` antes de instanciar `Paragraph`.
    *   Usar `SimpleDocTemplate` em A4 retrato com classe `NumberedCanvas` de duas passagens para renderizar cabeçalho institucional, data em `ZoneInfo("America/Sao_Paulo")` e rodapé `Página X de Y`, além de `Table(..., repeatRows=1)`.
    *   Tabela de `detalhamento_analitico` (`visao == 'analitica'`): bloco WBS por fase (`Fase`, `Item WBS`, `Classe`, `Previsto (R$)`, `Realizado (R$)`, `Desvio (R$)`, `Status`) e bloco Itens de NF (`NF / Fornecedor`, `Data`, `Fase(s)`, `Descrição`, `Qtd Líq.`, `Valor Líq. (R$)`, `Vínculo WBS`, `Classe`).
    *   Nome de arquivo em `Content-Disposition`: `relatorio_executivo_<slug>_<YYYYMMDD>.pdf`, onde `<slug>` é normalizado para `[a-z0-9_-]` sem acentos (`<fase-slug>` para 1 fase, `<cliente-slug>-consolidado` para múltiplas fases).
*   **Frontend (`uiSession.ts`, `useObraQueries.ts`, `RegistroAuditoria`):**
    *   `uiSession.ts`: chaves `obras_ui_cliente_id`, `obras_ui_projeto_id`, `obras_ui_tab` em `sessionStorage`.
    *   `RegistroAuditoria`: preencher `entidade`, `entidade_id`, `acao` (`desvinculo_wbs_rateio_percentual`, `edicao_wbs_e_classe_nf`, `promocao_aditivo_wbs`), `dados_antes`, `dados_depois`.
    *   `QueryClient` (`main.tsx`): `staleTime: 15_000`, `refetchOnWindowFocus: false`, `retry` com predicado retornando `true` apenas uma vez para `error.status >= 500` ou erro de rede (`false` para `4xx`).
    *   Chaves em `useObraQueries.ts`: `['clientes']`, `['projetos-macro', clienteId]`, `['projetos', clienteId]`, `['projeto', projetoId]` (reutilizado por Orçamento, Execução, Serviços e Compras da fase), `['repositorio-nfs', clienteId]`, `['taxonomia']`, `['materiais']`, `['fornecedores']`, `['relatorio-executivo', clienteId, projetoIdsKey, visao]`.

---

### Target Files to Create/Modify/Delete

#### Estágio 1 — Taxonomia Única, Saneamento Controlado e Regras Contábeis (Backend + DB)
1.  **Create** [migrations_unicas.py](../../src/backend/app/db/migrations_unicas.py) — Implementar módulo e entrypoint CLI idempotente (`python -m app.db.migrations_unicas`) contendo `ensure_schema_migrations()` (DDL aditivo para `classe_material`, `migracao_aplicada`, colunas `classe_id`/`subgrupo` e opcionais de embalagem em `preco_captura`), `ensure_taxonomia_canonica()`, e execução transacional única de `m001_taxonomia_unica_e_saneamento_icenv` conforme Especificação A.
2.  **Create** [taxonomia_service.py](../../src/backend/app/services/taxonomia_service.py) — Implementar leitura em árvore (`classe_material` → `categoria`), resolução de classe canônica e fallback padrão (`eh_diversos = TRUE`), CRUD exclusivo de `categoria` (Nível 2) e validação `HTTP 409` ao excluir categorias com materiais vinculados.
3.  **Modify** [entities.py](../../src/backend/app/models/entities.py) — Adicionar modelos `ClasseMaterial` (`classe_material`), `MigracaoAplicada` (`migracao_aplicada`), colunas aditivas `classe_id` (e `subgrupo` em `Categoria`, opcionais em `PrecoCaptura`) com políticas `ON DELETE` e índices especificados.
4.  **Modify** [main.py](../../src/backend/app/main.py) — Remover chamada automática a `seed_conciliacao_icenv(db)` do `lifespan`, condicionar `run_seeds(db)` exclusivamente a banco vazio (`Projeto` e `Usuario` == 0), atualizar `/api/ocr-tag` (expondo também `/api/v2/ocr-tag`) para ler `classe_material` e configurar CORS por settings.
5.  **Modify** [seed.py](../../src/backend/app/db/seed.py), [seed_projetos_completo.py](../../src/backend/app/db/seed_projetos_completo.py), [seed_servicos_icenv.py](../../src/backend/app/db/seed_servicos_icenv.py) e [seed_conciliacao_icenv.py](../../src/backend/app/db/seed_conciliacao_icenv.py) *(4 itens de seed alinhados abaixo)*:
    *   `seed.py` — Alinhar `seed_taxonomia` para vincular `classe_id` em `classe_material` durante bootstrap de banco vazio.
    *   `seed_projetos_completo.py` — Corrigir nomes de classes legados (`Marmoraria & Divisórias`, `Gesso & Drywall`, `Caçambas & Serviços Preliminares`) caso o bootstrap rode em ambiente zerado.
    *   `seed_servicos_icenv.py` — Garantir execução apenas sob guarda explícita de bootstrap/laboratório sem sobrescrever edições manuais.
    *   `seed_conciliacao_icenv.py` — Corrigir mapeamentos equivocados originais (Veneziana Sodimac e Massa Acrílica Coral) e restringir a execução manual explícita.
6.  **Modify** [orcamento_sync_service.py](../../src/backend/app/services/orcamento_sync_service.py) — Ler ordem/nomes de `classe_material`, atualizar `CANONICAL_CLASSE_ALIASES` e `CLASSE_KEYWORDS` (migrando esquadrias/portas/vidros/box de `Marmoraria & Divisórias` para `Esquadrias & Vidraçaria`), trocar fallback `"Bruto / Estrutura"` para `eh_diversos = TRUE`, refatorar `get_conciliacao_fase` para juntar `ItemCompra` via `NfAlocacaoFase.compra_id` em rateios multi-fase (cobrindo `len == 1`, guarda de divisão zero e distribuição de centavos), verificar ajustes contra `(frete_rateado - desconto_mantido_rateado - ajuste_devolucao_global_rateado)`, eliminar N+1 via pré-carregamento em lote de `Material`/`Categoria`/`ItemProjeto` e implementar precedência determinística de `vincular-wbs` com `RegistroAuditoria`.
7.  **Modify** [nf_split_service.py](../../src/backend/app/services/nf_split_service.py) — Aplicar bloqueio `with_for_update()` na compra/alocações e limpar `item_projeto_id` dos itens quando a NF for convertida para `criterio_split in ('percentual', 'valor_manual')` com `len(alocacoes) > 1`, gravando `RegistroAuditoria`.
8.  **Modify** [devolucao_service.py](../../src/backend/app/services/devolucao_service.py) — Aplicar bloqueio `with_for_update()` em devoluções e consumo de crédito, espelhar alocações `percentual`/`valor_manual` da NF original no documento `devolucao_credito` e manter `status_item_compra` (`ativo`/`devolvido_parcial`/`devolvido`) consistente com o cálculo líquido por item e global.
9.  **Modify** [invoice_agent.py](../../src/backend/app/services/invoice_agent.py) — Substituir classes hardcoded de `_infer_category` pela tabela canônica `classe_material` com fallback em `Materiais Diversos`.
10. **Modify** [ia.py](../../src/backend/app/api/endpoints/ia.py) — Substituir classes hardcoded em `dimensionar_ambiente_ia` por consulta/resolução em `classe_material` (`classe_id`).
11. **Modify** [schemas.py](../../src/backend/app/api/schemas.py) — Definir/atualizar `CategoriaIn/Out`, `MaterialCreateIn/UpdateIn`, extensão de `CapturaCompletaIn`, `CompraManualCreateIn`, `PromoverItemCompraWbsIn` (`classe_id`, fallback `eh_diversos`), `VincularWbsPatchIn` e `RelatorioExecutivoOut`.
12. **Modify** [suprimentos.py](../../src/backend/app/api/endpoints/suprimentos.py) — Expor `GET /api/v2/suprimentos/taxonomia/arvore` e CRUD de categorias (`HTTP 409` se referenciadas), CRUD de materiais (`HTTP 409` se referenciados) e fornecedores, estender `POST /api/v2/suprimentos/captura/salvar`, atualizar `analisar_etiqueta_ocr` para `classe_material`, remover `POST /api/v2/suprimentos/captura/sincronizar-lote` e eliminar N+1 em `GET /api/v2/suprimentos/materiais`.
13. **Modify** [projetos.py](../../src/backend/app/api/endpoints/projetos.py) — Estender `ProjetoCreateIn` (`ambientes`, `etapas` e retorno de `cenario_id`) e `ItemProjetoCreateIn`/`ItemProjetoUpdateIn` (`classe_id`), eliminar N+1 em `GET /api/v2/projetos`, e manter temporariamente `PUT /api/v2/projetos/{projeto_id}/servicos-sync` até o Estágio 2 concluir a limpeza de chamadores.
14. **Modify** [financeiro.py](../../src/backend/app/api/endpoints/financeiro.py) — Atualizar `PATCH /api/v2/financeiro/itens-compra/{id}/vincular-wbs` e `POST /api/v2/financeiro/itens-compra/{id}/promover-wbs` (`classe_id`), propagar `classe_id` em `_serialize_itens_compra`, `registrar_compra` (`POST /api/v2/financeiro/compras`) e `confirmar_compra_ingestao`, e eliminar N+1 na serialização de compras.

*Checkpoint Estágio 1:* executar `pytest` em `src/backend` e validar execução idempotente de `m001` no snapshot de `obras_dev_db`.

#### Estágio 2 — Arquitetura Backend-First no Frontend (`@tanstack/react-query`) e Remoção Offline
15. **Modify** [package.json](../../src/frontend/package.json) — Adicionar `@tanstack/react-query`.
16. **Create** [uiSession.ts](../../src/frontend/src/services/uiSession.ts) — Armazenar exclusivamente `obras_ui_cliente_id`, `obras_ui_projeto_id` e `obras_ui_tab` em `sessionStorage`.
17. **Create** [useObraQueries.ts](../../src/frontend/src/hooks/useObraQueries.ts) — Centralizar queries e mutations do React Query (`useClientes`, `useProjetosMacro`, `useProjetos`, `useProjetoDetalhe` como fonte única da fase, `useRepositorioNfs`, `useTaxonomia`, `useMateriais`, `useFornecedores`, `useRelatorioExecutivo`), predicado `retry` restrito a erros de rede/`5xx` e invalidações atômicas por chave.
18. **Modify** [types.ts](../../src/frontend/src/types.ts) — Adicionar tipagens para `ClasseMaterial`, `TaxonomiaArvore`, `RelatorioExecutivoOut` (visões executiva e analítica) e remover `ItemFilaOffline`.
19. **Modify** [apiService.ts](../../src/frontend/src/services/apiService.ts) — Implementar `apiFetch<T>()` (tratando `204`, erros JSON/texto não estruturados e lançamento de `ApiError`) e `apiDownloadBlob()`, remover `catch { return []; }` silenciosos e adicionar clientes para taxonomia, catálogo, `/captura/salvar`, fornecedores, compras manuais e relatório/PDF.
20. **Modify** [ocrService.ts](../../src/frontend/src/services/ocrService.ts) — Remover `storageService`, `SAMPLE_TAGS` e enfileiramento offline, apontando captura para `/api/v2/ocr-tag` e propagando `ApiError`.
21. **Modify** [main.tsx](../../src/frontend/src/main.tsx) — Configurar `QueryClientProvider`, remover registro de `sw.js` e executar desregistro limpo de Service Workers legados no boot do navegador.
22. **Modify** [index.html](../../src/frontend/index.html) — Remover referências de cache offline/Service Worker incompatíveis com o modo backend-first.
23. **Modify** [App.tsx](../../src/frontend/src/App.tsx) — Substituir estados locais espelhados, `sync*FromBackend`, `*RefreshKey`, fila offline e chamadas a `storageService` pelos hooks de `useObraQueries.ts`, `uiSession.ts` e banner/estado global de `ApiError` com botão *"Tentar novamente"*.
24. **Modify** [Header.tsx](../../src/frontend/src/components/Header.tsx) — Remover propriedades e indicador de fila offline.
25. **Modify** [Sidebar.tsx](../../src/frontend/src/components/Sidebar.tsx) — Remover propriedades e atalho/badge de fila offline e sincronizar aba ativa com `uiSession.ts`.
26. **Modify** [TaxonomyModal.tsx](../../src/frontend/src/components/TaxonomyModal.tsx) — Substituir `DEFAULT_TAXONOMIA` e `storageService` por consumo de `/api/v2/suprimentos/taxonomia/arvore` e mutations de categorias (exibindo agrupamento opcional por `subgrupo` dentro do Nível 2).
27. **Modify** [CatalogScreen.tsx](../../src/frontend/src/components/CatalogScreen.tsx) — Consumir taxonomia única e materiais via React Query com atualização de interface de props.
28. **Modify** [MaterialDetailModal.tsx](../../src/frontend/src/components/MaterialDetailModal.tsx) — Persistir capturas de preço e edições via `POST /api/v2/suprimentos/captura/salvar` e `/api/v2/suprimentos/materiais/{id}`.
29. **Modify** [RegisterPurchaseModal.tsx](../../src/frontend/src/components/RegisterPurchaseModal.tsx) — Remover `storageService` e gravar compra manual diretamente via `POST /api/v2/financeiro/compras`.
30. **Modify** [AddItemToProjectModal.tsx](../../src/frontend/src/components/AddItemToProjectModal.tsx) — Remover `storageService` e persistir novos itens WBS (inclusive previsão `Materiais Diversos`) via `/api/v2/projetos/{id}/itens` com `classe_id`.
31. **Modify** [NewProjectModal.tsx](../../src/frontend/src/components/NewProjectModal.tsx) — Remover `storageService` e criar fase, ambientes e etapas em chamada única ao `POST /api/v2/projetos`, usando `cenario_id` retornado pelo backend.
32. **Modify** [BudgetScreen.tsx](../../src/frontend/src/components/BudgetScreen.tsx) — Remover `storageService` e fallback de R$ 17.000 em mão de obra, usar `classe_material` como ordenação única, atualizar o `<select>` legado de `+ Aditivo WBS` para usar as 11 classes canônicas e persistir `handleSaveBdi` (`contingenciaPercent`) via `PUT /api/v2/projetos/{id}`.
33. **Modify** [PrintBudgetModal.tsx](../../src/frontend/src/components/PrintBudgetModal.tsx) — Manter restrito à impressão rápida da grade WBS por ambiente alimentada por props/dados do React Query sem `storageService`.
34. **Modify** [ProjectsScreen.tsx](../../src/frontend/src/components/ProjectsScreen.tsx) — Remover valores financeiros e datas hardcoded substituindo por métricas vindas do backend.
35. **Modify** [SuppliersScreen.tsx](../../src/frontend/src/components/SuppliersScreen.tsx) — Remover array estático `baseHomologada` e renderizar dados reais vindos da query de fornecedores (`useFornecedores`).
36. **Modify** [NfRepositoryScreen.tsx](../../src/frontend/src/components/NfRepositoryScreen.tsx) — Remover cálculo/fallback offline local e consumir `useRepositorioNfs` com exibição explícita de erro.
37. **Modify** [ExecutionScreen.tsx](../../src/frontend/src/components/ExecutionScreen.tsx) — Remover `useState` espelhado e `conciliacaoRefreshKey`, consumindo diretamente o hook da fase (`useProjetoDetalhe`).
38. **Modify** [MobileCanteiroScreen.tsx](../../src/frontend/src/components/MobileCanteiroScreen.tsx) — Remover persistência de checklist em `localStorage` e ler/salvar via estado/endpoints do backend.
39. **Modify** [InvoiceIngestionModal.tsx](../../src/frontend/src/components/InvoiceIngestionModal.tsx) — Remover espelhamento em `storageService` e substituir chamadas `fetch` diretas (`:8080/api/financeiro/...`) pelo wrapper `apiFetch` em `/api/v2`.
40. **Modify** [NfItensExpandPanel.tsx](../../src/frontend/src/components/NfItensExpandPanel.tsx) — Habilitar edição inline (vincular/trocar item WBS filtrado pela fase, desvincular, alterar `classe_id` e acionar `POST /api/v2/financeiro/itens-compra/{id}/promover-wbs`) em itens pendentes e já vinculados.
41. **Modify** [ExecutiveDashboardScreen.tsx](../../src/frontend/src/components/ExecutiveDashboardScreen.tsx) — Remover dependência de props legadas de `App.tsx` mantendo compilação sobre os hooks base de React Query no checkpoint do Estágio 2 e isolando o escopo da fase ativa no bloco de serviços.
42. **Modify** [ServicesManagementScreen.tsx](../../src/frontend/src/components/ServicesManagementScreen.tsx), [ObraControlesScreen.tsx](../../src/frontend/src/components/ObraControlesScreen.tsx), [ClientsScreen.tsx](../../src/frontend/src/components/ClientsScreen.tsx), [CockpitScreen.tsx](../../src/frontend/src/components/CockpitScreen.tsx), [PhysicalTrackingScreen.tsx](../../src/frontend/src/components/PhysicalTrackingScreen.tsx), [BlueprintsScreen.tsx](../../src/frontend/src/components/BlueprintsScreen.tsx) e [ProjectItemModal.tsx](../../src/frontend/src/components/ProjectItemModal.tsx) — Atualizar contratos de props/callbacks para consumir invalidações do React Query em substituição a `App.tsx` refresh keys.
43. **Modify** [projetos.py](../../src/backend/app/api/endpoints/projetos.py) — Remover o endpoint legado duplicado `PUT /api/v2/projetos/{projeto_id}/servicos-sync` após remoção de todos os chamadores frontend (mantendo `orcamento_mao_obra` gerenciado via `PUT /api/v2/projetos/{id}`).
44. **Delete** [sw.js](../../src/frontend/public/sw.js) — Remover Service Worker interceptor de fallback offline.
45. **Delete** [storageService.ts](../../src/frontend/src/services/storageService.ts) — Eliminar persistência paralela de entidades em `localStorage`.
46. **Delete** [OfflineQueueModal.tsx](../../src/frontend/src/components/OfflineQueueModal.tsx) — Remover o modal de fila offline descontinuado.
47. **Delete** [initialData.ts](../../src/frontend/src/data/initialData.ts) — Remover dados estáticos de domínio em runtime do bundle do frontend.

*Checkpoint Estágio 2:* executar `tsc --noEmit && npm run build` em `src/frontend` sem erros e validar ausência de referências a `storageService`, `OfflineQueueModal`, `initialData` e `sw.js`.

#### Estágio 3 — Relatório Executivo Unificado (JSON + PDF ReportLab)
48. **Modify** [requirements.txt](../../src/backend/requirements.txt) — Adicionar `reportlab>=4.2.0` às dependências do backend.
49. **Create** [relatorio_executivo_service.py](../../src/backend/app/services/relatorio_executivo_service.py) — Consolidar payload canônico `RelatorioExecutivoOut` para seleção livre de fases do cliente, reutilizando `get_conciliacao_fase`, rateios de serviços, NFs deduplicadas, separação entre `itens_avulsos` e `itens_rateados`, pendências/créditos e `detalhamento_analitico`.
50. **Create** [relatorio_pdf_builder.py](../../src/backend/app/services/relatorio_pdf_builder.py) — Gerar PDF A4 vetorial em Python puro via ReportLab (registro de fonte TTF UTF-8, sanitização XML de textos, `NumberedCanvas` duas passagens `Página X de Y`, formatação `pt-BR`, tabelas com `repeatRows=1` e alternância executiva/analítica).
51. **Modify** [impressoes.py](../../src/backend/app/api/endpoints/impressoes.py) — Substituir `regex=` depreciado no parâmetro `formato: str = Query("json", regex="^(json|html)$")` por `pattern=` na linha 24, mantendo a rota de lista de compras compatível.
52. **Create** [relatorios.py](../../src/backend/app/api/endpoints/relatorios.py) e **Modify** [router.py](../../src/backend/app/api/router.py) — Expor `GET /api/v2/relatorios/executivo` e rota síncrona `def` `GET /api/v2/relatorios/executivo/pdf` (`StreamingResponse` `application/pdf` com `<slug>` ASCII sanitizado) em `relatorios.py`, registrando-o em `router.py` exclusivamente sob `prefix=""` (sem duplo mount `/impressoes/relatorios/*`).
53. **Modify** [financeiro.py](../../src/backend/app/api/endpoints/financeiro.py) — Redirecionar/aliar `GET /api/v2/relatorios/executivo-financeiro` sobre `relatorio_executivo_service.py` (marcado como depreciado em OpenAPI) para eliminar cálculo divergente.
54. **Modify** [ExecutiveDashboardScreen.tsx](../../src/frontend/src/components/ExecutiveDashboardScreen.tsx) — Alimentar totalizadores via `GET /api/v2/relatorios/executivo` e adicionar o painel **"Exportar Relatório Executivo (PDF)"** com seleção multi-fase e alternância **Visão Executiva / Visão Analítica Completa** via `apiDownloadBlob`.

#### Transversal — Testes & Documentação (Estágios 1–3)
55. **Create** [requirements-dev.txt](../../src/backend/requirements-dev.txt) — Declarar `pytest` e `httpx` para execução da suíte de testes backend.
56. **Create** [conftest.py](../../src/backend/tests/conftest.py) — Configurar fixture de sessão PostgreSQL isolada (com rollback por teste) compatível com DDL e funções nativas.
57. **Create** [test_conciliacao_e_relatorio.py](../../src/backend/tests/test_conciliacao_e_relatorio.py) — Suíte automatizada (`pytest`) cobrindo `m001`, regras contábeis, endpoints de taxonomia/WBS/relatório, casos negativos e PDF ReportLab.
58. **Modify** [MODELO_DE_DADOS.md](../MODELO_DE_DADOS.md) — Atualizar diagrama e dicionário de dados com `classe_material`, `migracao_aplicada`, colunas `classe_id`/`subgrupo` e arquitetura backend-first sem `localStorage`.
59. **Modify** [README.md](../../README.md) — Atualizar a seção de arquitetura substituindo a descrição de PWA Offline-First pelo modelo Backend-First conectado ao PostgreSQL.

---

### Verification Plan

#### 1. Backend & Regras Contábeis (`pytest` + Verificação SQL em snapshot de `obras_dev_db`)
*   **Migração e Saneamento (`m001` via CLI):** Executar `python -m app.db.migrations_unicas` em snapshot restaurado de `obras_dev_db` (após backup `pg_dump`) e confirmar em SQL que:
    *   `classe_material` possui exatamente as 11 classes ordenadas (`ordem 10..110`) e `migracao_aplicada` contém `m001_taxonomia_unica_e_saneamento_icenv`;
    *   Em segunda execução do CLI e em reinício subsequente da API, `m001` e `run_seeds` **não** reexecutam nem sobrescrevem edições manuais posteriores;
    *   O item `OV-1918242567` (Sodimac) aponta para `item-pas-venezianas-dormitorio` (`Esquadrias & Vidraçaria`) e a classe `Caçambas & Serviços Preliminares` não contém itens de esquadrias, vidraçaria ou pintura após `m001`;
    *   `Massa Acrílica Coral` (`NFC-e 40.956` e `NFC-e 9401/88658`) está em `Pintura` e desvinculada de `item-pas-6` (Torneira).
*   **Testes Automatizados (`pytest` sobre fixture PostgreSQL):**
    *   `test_m001_idempotente_e_no_op_db_limpo`: valida execução em base ICENV, no-op em segunda execução e segurança em banco vazio.
    *   `test_rateio_percentual_soma_exata`: NF rateada entre 2 fases (`60%` / `40%`) em modo `percentual` tem todos os itens recuperados via `NfAlocacaoFase`, alocados nas classes de cada fase dentro de `R$ 0,02` contra `(frete_rateado - desconto_mantido_rateado)` e sem vínculo WBS ambíguo (incluindo `len(alocacoes) == 1` e `valor_total_nf == 0`).
    *   `test_devolucao_parcial_com_desconto_e_split`: valida `valor_liquido_item` com desconto geral e espelhamento proporcional do documento `devolucao_credito` em NF rateada entre fases.
    *   `test_vinculo_n_para_1_materiais_diversos_e_fallback`: múltiplos itens miúdos vinculados ao item previsto de `Materiais Diversos` somam corretamente e descrições não mapeadas caem em `eh_diversos = TRUE`.
    *   `test_edicao_wbs_precedencia_e_guards`: valida precedência única de `PATCH /api/v2/financeiro/itens-compra/{id}/vincular-wbs`, bloqueio cross-phase (`400`/`404`), `HTTP 409 Conflict` ao deletar categoria/material referenciado e registro em `RegistroAuditoria`.

#### 2. Relatório Executivo JSON + PDF (`ReportLab`)
*   **Consistência Matemática (`pytest` em `GET /api/v2/relatorios/executivo`):** Para fase única, subconjunto e todas as fases do cliente ICENV, confirmar que `materiais_realizado_liquido` coincide com a soma de `get_conciliacao_fase`, que `itens_rateados` não disparam `"PARCIAL"` falsamente, que validação `cliente_id`/`projeto_ids` rejeita mistura cross-cliente (`HTTP 400`) e que serviços/parcelas respeitam o escopo selecionado.
*   **Geração e Integridade do PDF (`pytest` + inspeção visual em `GET /api/v2/relatorios/executivo/pdf`):**
    *   Confirmar HTTP `200`, `Content-Type: application/pdf`, `Content-Disposition` com `<slug>` ASCII sanitizado e assinatura `%PDF-1.4` (ou superior) em `visao=executiva` e `visao=analitica`, inclusive com texto contendo `&`, `<`, `>`, acentuação portuguesa e pendências em aberto (sem bloqueio).
    *   Renderizar páginas do PDF gerado em imagem (ou abrir em visualizador PDF) conferindo layout A4, cabeçalho institucional, tabela Previsto × Realizado × Desvio por classe, lista de NFs, serviços, bloco de pendências/créditos e numeração `Página X de Y`.

#### 3. Frontend Backend-First & Jornadas End-to-End (Build + Browser)
*   **Build & Higiene Estática:** Executar `tsc --noEmit && npm run build` sem erros e confirmar via busca em `src/frontend/` ausência de referências a `storageService`, `OfflineQueueModal`, `initialData` e `sw.js`.
*   **Smoke & E2E em Navegador (CUJs 1–4):**
    1.  **CUJ 1 (Persistência sem dessincronização):** Criar categoria em `TaxonomyModal`, registrar preço no Catálogo, lançar compra manual, incluir item previsto de `Materiais Diversos` no orçamento, recarregar a página (`F5`) e confirmar persistência no PostgreSQL com totais atualizados em Orçamento, Execução e Dashboard.
    2.  **CUJ 2 (Correção de classificação e vínculo de item de NF):** No Repositório de NFs, expandir uma NF, editar o vínculo WBS ou a classe de um item já vinculado (além de vincular miudezas ao item previsto de `Materiais Diversos` e testar promoção para aditivo), recarregar (`F5`) e confirmar matriz Previsto × Realizado recalculada em `BudgetScreen`.
    3.  **CUJ 3 (Rateio Percentual & Multi-fase):** Ratear uma NF percentualmente entre 2 fases (`70%` / `30%`), verificar o reflexo proporcional em ambas as fases e gerar o relatório consolidando essas 2 fases.
    4.  **CUJ 4 (Exportação PDF & Visibilidade de Erro):** No `ExecutiveDashboardScreen`, selecionar fases arbitrárias, alternar `Visão Executiva / Visão Analítica Completa`, baixar ambos os PDFs; simular resposta `500`/`404` da API e confirmar exibição explícita da mensagem de erro com opção de retry em vez de fallback silencioso.

---

*Drafted with EGM*
