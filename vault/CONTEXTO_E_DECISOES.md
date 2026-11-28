# 🧠 Vault de Conhecimento: Contexto e Decisões de Arquitetura

Este documento consolida o histórico de decisões técnicas, premissas de projeto e direcionamentos estratégicos alinhados durante a concepção do **Sistema de Obras**. Ele serve como fonte da verdade e memória persistente para guiar o desenvolvimento das próximas fases.

---

## 1. Origem e Propósito do Projeto
* **Problema Central:** Obras institucionais (como de igrejas e reformas comerciais) sofrem com perda de histórico de cotações, orçamentos dispersos em mensagens de WhatsApp, anotações em papel e descontrole entre o que foi planejado e o que realmente foi pago em notas fiscais e parcelas de cartão.
* **Origem:** O pré-projeto nasceu documentado em [`prontuario-app-materiais-construcao.md`](../docs/prontuario-app-materiais-construcao.md) no repositório de obras da igreja (`Obras_2026`), sendo posteriormente promovido a um repositório dedicado de software (`G:\Meu Drive\01 Projetos\sistema_de_obras`).
* **Decisão de Separação (atualizada em D08):** Inicialmente mantida em `H:\Meu Drive\01. ICENV\Obras_2026`, a pasta documental da igreja foi incorporada em 16/11/2026 como cliente piloto em `clientes/icenv_2026/` (ignorada no `.gitignore`), consolidando software e projetos no mesmo workspace pessoal.

---

## 2. Decisões Críticas de Arquitetura e Negócio

### D01 — Abordagem Offline-First para Captura em Loja
* **Decisão:** O aplicativo mobile/PWA deve operar em modo offline total durante a coleta de preços e fotos em lojas de materiais de construção.
* **Motivação:** Grandes depósitos de materiais de construção (galpões metálicos) e lojas no subsolo frequentemente possuem zonas sem cobertura 4G/5G. As fotos e os dados preenchidos devem ser gravados localmente (IndexedDB / SQLite) e sincronizados em segundo plano assim que houver conexão.

### D02 — Human-in-the-Loop na Extração por Visão Computacional (OCR)
* **Decisão:** A inteligência artificial (OCR / Vision multimodal) nunca deve persistir itens no catálogo definitivo sem uma tela prévia de confirmação e revisão manual pelo usuário.
* **Motivação:** Etiquetas de lojas brasileiras possuem enorme heterogeneidade: preços parcelados em fonte garrafal, preço à vista em tamanho reduzido, códigos de barras danificados e reflexos na embalagem. A validação assistida garante integridade total da base.

### D03 — Fator de Conversão de Embalagem (Projeto m² vs Venda Caixa)
* **Decisão:** O modelo de dados deve armazenar tanto a unidade consumível de projeto (m², metro linear, saco) quanto a unidade comercial de venda da loja (caixa, fardo), com o atributo `fator_embalagem` (ex: 2,14 m²/caixa).
* **Motivação:** Um projeto exige 35 m² de porcelanato. Uma loja vende em caixas de 2,14 m² e outra em caixas de 1,80 m². O sistema precisa calcular automaticamente o número inteiro de caixas fechadas necessárias, arredondando sempre para cima e prevendo a margem de quebra técnica (+10%).

### D04 — Gestão de Parcelamento e Fluxo Financeiro (À Vista vs Cartão)
* **Decisão:** O módulo financeiro deve contemplar nativamente a divisão entre pagamentos à vista/Pix e pagamentos parcelados no cartão corporativo (1x a 6x), com a entidade `parcela_pagamento`.
* **Motivação:** Identificado na análise da obra real de 2024 da ICENV que a igreja utilizou 82,7% à vista e 17,3% em cartão parcelado (3x) para proteger seu fluxo de caixa mensal perante a entrada de dízimos e ofertas.

### D05 — Inclusão de Mão de Obra e Visão Holística da Obra
* **Decisão:** Embora o foco inicial do app fosse cotação de materiais, o sistema foi expandido para incorporar a entidade `servico_mao_obra`.
* **Motivação:** Na obra real ICENV 2026, a mão de obra representa R$ 32.500,00 (60% do custo total de R$ 53.800,00). Um sistema que gerenciasse apenas materiais forneceria uma Curva S e um custo total incompletos para a diretoria.

### D06 — Simulações Comparativas por Cenários (A/B)
* **Decisão:** A entidade `cenario` permite vincular diferentes alternativas de acabamento (ex: Cenário Econômico vs Cenário Durabilidade Institucional) aos mesmos cômodos/ambientes da obra.
* **Motivação:** Facilita reuniões de comissão e aprovação de conselho, gerando relatórios instantâneos de comparação de custo por metro quadrado.

### D07 — Hospedagem no Home Lab e Operação Mobile (Offline-First + Tailscale)
* **Decisão:** O sistema será executado 24/7 no **Home Lab (Notebook Dell)**, retirando os containers do workstation local e preservando 100% dos recursos da **VPS Oracle-SGM** para automações e serviços institucionais.
* **Operação Mobile em Trânsito / Lojas:** Quando externo, o objetivo do aplicativo é **exclusivamente a captura ágil de informações** (fotos de etiquetas, preços à vista/prazo e anotações), operando com recursos **offline-first** (PWA / IndexedDB / Service Worker). Não há necessidade de conectividade ou sincronização instantânea em tempo real durante a visita às lojas.
* **Acesso Remoto Sob Demanda:** O sistema é de uso pessoal/interno. Caso seja necessário acessar o backend remotamente fora da rede Wi-Fi residencial, utiliza-se a VPN **Tailscale** já ativa no ecossistema (`100.x.y.z`).
* **Desafio Técnico — Terminação HTTPS para Upgrade do App:** Navegadores móveis exigem estritamente conexão **HTTPS** para registrar Service Workers, permitir instalação na tela inicial e realizar **atualizações transparentes de versão (upgrades de bundle)**. Mesmo na rede interna/Tailscale, o Home Lab precisará de terminação SSL válida (ex.: via `tailscale cert`, Caddy local ou Cloudflare Tunnel) para viabilizar o ciclo de vida do PWA.

### D08 — Consolidação Multi-Cliente em `clientes/` (Migração ICENV 2026)
* **Decisão (16/11/2026):** Incorporar os projetos físicos de obras dentro do workspace pessoal `G:\Meu Drive\01 Projetos\sistema_de_obras\clientes\<cliente>\`, começando pela ICENV em `clientes/icenv_2026/`.
* **Isolamento Git vs Google Drive:** O diretório `clientes/` foi adicionado ao `.gitignore` para evitar versionamento de arquivos binários pesados (`75,8 MB` de DWGs, DXFs, PDFs, PNGs, JPGs e `.blend`) no histórico do Git, mantendo a sincronização na nuvem via Google Drive e a operação integrada em um único workspace de IDE/IA.
* **Registro da Sessão:** Detalhes técnicos da conversão para Banheiro Feminino (Opção 2), reparo do Blender/Bonsai e sincronização CAD/3D registrados em [`HANDOFF_MIGRACAO_ICENV_2026-11-16.md`](./HANDOFF_MIGRACAO_ICENV_2026-11-16.md).

### D09 — Arquitetura Multi-Nível (`Cliente → Projeto → Obras`), Isolamento por Obra e Docker Dev NTFS
* **Decisão (23–27/11/2026):** Estruturar o portfólio em 3 níveis relacionais (`cliente → projeto_macro → projeto`), estratificar a navegação em **Portfólio Global**, **Área da Obra** (isolada por `projetoId`) e **Áreas Comuns**, e conectar `ClientsScreen`, `CockpitScreen`, `ObraControlesScreen`, `NewProjectModal` e `BlueprintsScreen` diretamente aos endpoints PostgreSQL via `apiService.ts`, removendo fallbacks hardcoded de obras piloto (`ExecutiveDashboardScreen.tsx`, `MobileCanteiroScreen.tsx`, `BlueprintsScreen.tsx`).
* **Ambiente Docker Dev:** Como o Docker Desktop WSL2 não monta bind-mounts de `G:\Meu Drive\`, o desenvolvimento com hot-reload roda no espelho NTFS `C:\Docker\projects\sistema_de_obras` (`docker-compose.dev.yml`, portas `3080`/`8080`/`5435`), sincronizado com o Drive canônico pelo script `dev-sync.ps1` e mantendo a produção do Home Lab (`192.168.15.176`) intacta. Detalhes registrados em [`HANDOFF_ARQUITETURA_DEV_2026-11-23.md`](./HANDOFF_ARQUITETURA_DEV_2026-11-23.md).

### D10 — Condições de Pagamento Dinâmicas e Preservação de Parcelas em Crédito
* **Decisão (28/11/2026):** Suportar nativamente condições *À vista*, *Parcelado em N vezes* e *Crédito em Loja* (`credito_loja`) na ingestão e edição de compras (`PaymentConditionControl.tsx`, `paymentSchedule.ts`, `PATCH /api/v2/compras/{compra_id}/pagamento`).
* **Regra Financeira de Devolução:** Em devoluções com geração de crédito no fornecedor, **as parcelas originais (`parcela_pagamento`) da compra de origem permanecem intactas**, pois a obrigação no cartão/boleto continua existindo e o crédito retornado é tratado como forma de pagamento para novos itens.

### D11 — Repositório Único de NFs por Cliente, Deduplicação SHA-256 & Split Multi-Fases
* **Decisão (28/11/2026):** Notas fiscais que atendem múltiplas frentes da mesma igreja/cliente passam a ingressar em nível de cliente (`compra.cliente_id`) via **Repositório Único de NFs** (`NfRepositoryScreen.tsx`, `POST /api/v2/clientes/{id}/repositorio-nfs/scan` com deduplicação por `arquivo_hash_sha256` em `04. Rep_NFs`), sendo rateadas entre obras pela tabela `nf_alocacao_fase` e modal `NfSplitModal.tsx` (`nf_split_service.py`) sob os critérios `unico`, `percentual`, `valor_manual` ou `por_item`.
* **Visibilidade por Item (`NfItensExpandPanel.tsx`):** Todas as visões de compras (`ExecutiveDashboardScreen.tsx`, `ExecutionScreen.tsx` e `NfRepositoryScreen.tsx`) permitem expandir os itens da NF para inspecionar fase alocada, status individual (`ativo`, `devolvido_parcial`, `devolvido`) e acionar devolução/troca diretamente.

### D12 — Devolução Parcial por Item, Frete Realizado e Exclusão da Composição WBS
* **Decisão (28/11/2026):** Permitir devolução integral ou parcial por item (`ItemCompra` → `ItemDevolucao` via `DevolucaoCreditoModal.tsx` e `devolucao_service.py`), gerando saldo em `credito_fornecedor` proporcional ao preço do item (abatível em futuras compras via `credito_aplicacao`).
* **Frete Não Reembolsável:** Na devolução parcial, o `valor_frete` da compra original **é mantido integralmente no custo realizado**, por já ter sido prestado e cobrado na entrega.
* **Saneamento da WBS (`budgetComposition.ts`):** Itens de orçamento (`item_projeto`) marcados como `status_item = 'devolvido'` ou `'substituido'` deixam de entrar na soma de composição e têm preço/subtotal zerado na WBS, mantendo vínculo auditável via `substitui_item_id` e `motivo_devolucao`.

---

## 3. Marcos e Cronograma de Alinhamento
* **30/09/2026:** Análise e extração dos dados reais da obra anterior de 2024; homologação de 7 fornecedores parceiros históricos; atualização do modelo de dados para v1.1.
* **30/09/2026:** Migração formal para o repositório de produto `sistema_de_obras`.
* **10/10/2026:** Decisão arquitetural de migração da infraestrutura: saída da workstation local para o **Home Lab (Notebook Dell)**, preservando a VPS Oracle-SGM; alinhamento de operação mobile offline com Tailscale e requisito de HTTPS para upgrades do PWA.
* **13/10/2026:** Início oficial da obra piloto ICENV 2026 (Prazo: 5 semanas).
* **16/11/2026:** Consolidação do projeto **Banheiro Feminino (Opção 2)** (Elétrico R00 com PDF A3 1:25, Modelo 3D Blender + Bonsai reparado, Simulador Web 3D atualizado) e migração completa de `H:\Meu Drive\01. ICENV\Obras_2026` para `clientes/icenv_2026/`.
* **23/11/2026:** Entrega da arquitetura v3.1 (`Cliente → ProjetoMacro → Obras`), Cockpit Executivo, `ObraControlesScreen`, `ClientsScreen`, stack `docker-compose.dev.yml` + `dev-sync.ps1`, integração completa de `apiService.ts` com PostgreSQL e isolamento estrito por `projetoId` em `BlueprintsScreen.tsx`, `ExecutiveDashboardScreen.tsx` e `MobileCanteiroScreen.tsx`.
* **27/11/2026:** Consolidação e atualização geral da documentação técnica (`README.md`, `TECSPEC.md`, `MODELO_DE_DADOS.md`, `PRONTUARIO_DO_PRODUTO.md`, `PLANO_TESTE_FRONTEND.md`, `system.md`, `SKILL.md` e Vault) para o padrão v3.1.
* **28/11/2026:** Implementação da **v3.2** (Repositório Único de NFs com Split Multi-Fases, Condições de Pagamento & Desembolso dinâmico, Devolução Parcial por Item com Crédito em Loja e Expansão Inline de Itens das NFs) e auditoria completa das **23 NFs** reais de Outubro–Novembro/2026 da ICENV (`seed_nfs_nov2026.py`), fechando **R$ 38.969,60** líquidos alocados (`R$ 25.540,51` `OBRA-01` + `R$ 13.429,09` `OBRA-02`). Ver [`HANDOFF_EVOLUCAO_2026-11-28.md`](./HANDOFF_EVOLUCAO_2026-11-28.md).