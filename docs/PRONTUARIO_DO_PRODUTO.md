# Prontuário do Produto — App de Gestão de Materiais e Controle de Obras

## 1. Visão Geral e Contexto de Aplicação

**Objetivo do produto:** Aplicativo mobile/PWA para gestão integrada de suprimentos, orçamentos e custos de obras. Permite ao fiscal, arquiteto ou gestor fotografar etiquetas de materiais em depósitos físicos, extrair automaticamente dados técnicos e financeiros via OCR com inteligência artificial, catalogar itens com fator de conversão de embalagem, montar orçamentos comparativos por ambiente/cenário e controlar o fluxo de compras e medições no canteiro.

**Proposta de valor:** Eliminar anotações dispersas, orçamentos perdidos em fotos de WhatsApp e planilhas desconexas, estabelecendo uma esteira estruturada:  
**Captura em Depósito → Base Parametrizada → Simulação por Cenários → Lista de Compras/Desembolso → Execução (Real x Planejado)**.

**Projeto Piloto em Produção:** O sistema está sendo calibrado e validado diretamente na **Obra ICENV 2026**, com início oficial em **13/10/2026** (Reforma do Banheiro da Casa Pastoral e Bloco Masculino da Igreja).

---

## 2. Histórico e Aprendizados da Obra Anterior (Referência Real ICENV 2024)

Em 2024, a ICENV executou a reforma do **Banheiro de Acessibilidade**, reparo de vazamento de caixas d'água e substituição das esquadrias das salas de aula. A análise do fechamento financeiro dessa obra consolidou premissas cruciais para o desenho do aplicativo:

### 2.1 Números Consolidados da Obra 2024
* **Custo Total Executado e Pago:** **R$ 28.425,24**
  * Reforma Banheiro Acessibilidade: R$ 18.578,48
  * Troca de Janelas das Salas (4 unidades 150x120 em vidro): R$ 8.246,76
  * Vazamento e Reparos em Caixa D'água: R$ 1.600,00
* **Perfil de Desembolso:**
  * À Vista / Pix: R$ 23.525,11 (82,7%)
  * Parcelado em Cartão (1 a 3 parcelas): R$ 5.432,93 (17,3%)
* **Mão de Obra (MO):** Profissional Wagner (R$ 7.950 banheiro + R$ 2.450 janelas + R$ 1.000 caixa d'água).

### 2.2 Fornecedores Homologados do Ecossistema ICENV
A base de lojas do app já nasce pré-populada com os parceiros históricos da igreja:
1. **JER Depósito de Mat. Construção:** Fornecedor de cimento, areia, brita, blocos e materiais brutos de pronta entrega.
2. **Telhanorte:** Pisos, porcelanatos, louças, caixas acopladas, portas e barras de acessibilidade.
3. **Leroy Merlin:** Ralos sifonados, registros, chuveiros, tintas, plafons de LED e tomadas.
4. **Hiper Pedras:** Peitoris e soleiras em granito polido (parceiro estratégico para as divisórias de 2026).
5. **Gesso Mandaqui:** Forros, sancas e drywall.
6. **ANDRA:** Cabos flexíveis, eletrodutos, quadros e disjuntores DIN.
7. **Serralheria Parceira:** Esquadrias de alumínio/vidro temperado sob medida.

### 2.3 Lições Práticas Incorporadas ao App
1. **Controle de Parcelamento:** As igrejas e instituições utilizam compras à vista combinadas com cartão parcelado (2x a 6x) para equalizar o fluxo de caixa de doações/dízimos. O app deve registrar a forma de pagamento e o cronograma de parcelas.
2. **Fator de Embalagem:** O orçamento prevê m² de revestimento, mas a loja vende caixa de 2,14 m² ou 1,80 m²; cimento é saco de 50kg; areia é m³. O app precisa calcular automaticamente caixas fechadas com arredondamento seguro.
3. **Mão de Obra Integrada:** Sem controle de mão de obra (que representou ~40% do custo em 2024 e representa 60% em 2026), o acompanhamento financeiro fica incompleto.

---

## 3. Escopo e Fases de Entrega (Refatoração v2.0)

| Fase | Entregável | Alinhamento com a Obra 2026 (Início: 13/10/2026) | Status |
|---|---|---|---|
| **Fase 1 — Backend & Dados** | Schema PostgreSQL (Plantas, Versões, Compras Reais, RBAC) + Sub-roteadores modulares FastAPI | Ingestão das 8 faturas reais (R$ 19.932,96) e consolidação dos 3 projetos no PostgreSQL 16 | **Concluído** ✅ |
| **Fase 2 — Agente & CLI** | CLI `obras` (`status`, `print-lista`, `dimensionar`) + Skill `obras-gestor` para Antigravity IDE | Operação no terminal pelo gestor + regras de perda (+10%) e embalagem | **Concluído** ✅ |
| **Fase 3 — Operação Arquiteto** | Estratificação tripla (Chat sem atrito, IDE com Slash Commands, CLI) + Regras RBAC | Colaboração com arquitetos parceiros e envio de pranchas R00/R01 | **Concluído** ✅ |
| **Fase 4 — Web Cockpit & DBeaver**| Dashboard Gerencial com Curva S, Tracker de Faturas Reais, Módulo de Plantas e DBeaver | Gestão de Diretoria, prestação de contas e auditoria SQL direta desktop | **Concluído** ✅ |
| **Fase 5 — Mobile PWA Macro v2.2**| Design System Dark `#0b0f19`, Sidebar categorizada, Lightbox de canteiro, tabular-nums | Acompanhamento do canteiro sem atrito para o gestor em campo | **Concluído** ✅ |
| **Fase 6 — Ingestão Agêntica de NFs (IA Multimodal)** | Pipeline Híbrido: Fast-path XML SEFAZ + Gemini Vision para Cupons Térmicos (NFC-e/SAT) + Reconciliador WBS | Automação total de lançamento fiscal em Compras & Notas Fiscais, sem digitação manual | **Concluído** ✅ |
| **Fase 7 — Automação N8N & WhatsApp (v3.0)** | Workflow N8N (`LTaP8RbG4OgBQEWz`) + Evolution API v2 para grupo da obra → IA → `requisicao_campo` no PostgreSQL e painel com polling 15s | Integração com WhatsApp oficial `"Obra ICENV"` | **Concluído** ✅ |
| **Fase 8 — Arquitetura Multi-Nível & Isolamento por Obra (v3.1)** | Hierarquia `Cliente → Projeto → Obras`, `CockpitScreen`, `ObraControlesScreen`, `ClientsScreen`, persistência PostgreSQL via `apiService.ts` e isolamento completo por `projetoId` (`BlueprintsScreen`, `ExecutiveDashboardScreen`, `MobileCanteiroScreen`) | Segregação completa entre Casa Pastoral (`OBRA-01`), Fase 2 (`OBRA-02`) e novos clientes/obras | **Concluído** ✅ |


---

## 4. Módulo 1 — Captura e Cadastro Inteligente de Materiais

### 4.1 Fluxo de Captura
1. Usuário fotografa a etiqueta do produto na loja (etiqueta de gôndola, caixa ou código de barras).
2. OCR Multimodal extrai com precisão:
   - Marca/Fabricante (ex: Portobello, Tigre, Docol, Coral, Votoran)
   - Modelo/Referência/SKU
   - Preço à vista (Pix/dinheiro) e preço a prazo/cartão
   - Unidade de venda (un, m², caixa, kg, saco, lata 18L)
   - Metragem contida na embalagem (ex: 2,14 m²/cx)
   - Loja (seleção rápida entre lojas homologadas ou nova loja via GPS)
3. Tela de confirmação/revisão com preenchimento assistido (validação humana obrigatória).
4. Item salvo no catálogo local com sincronização em nuvem quando houver conexão.

### 4.2 Requisitos Técnicos
- **Offline-First:** Armazenamento local (IndexedDB / SQLite) com fila de sincronização assíncrona.
- **Deduplicação de Itens:** Identificação de mesmo SKU/modelo em lojas diferentes para alimentar histórico e comparativo de preços.

---

## 5. Módulo 2 — Base de Dados e Taxonomia Homologada

Estrutura hierárquica configurável: **Classe → Categoria → Tipo → Item**

Taxonomia padronizada compatível com a `Lista_Mestra_de_Materiais.md`:
* **Bruto / Estrutura:** Cimento CP II, areia lavada, pedra brita, blocos cerâmicos, argamassa AC-III, impermeabilizantes (Viaplus/Sika).
* **Revestimentos:** Pisos porcelanatos retificados, azulejos de parede, rejuntes epóxi/acrílico, soleiras em granito.
* **Hidráulica:** Tubos e conexões soldáveis água fria, esgoto série normal, registros de gaveta/pressão, ralos anti-odor.
* **Elétrica:** Cabos flexíveis antichama, eletrodutos corrugados, caixas 4x2/4x4, disjuntores DIN, luminárias LED.
* **Louças & Metais:** Bacias sanitárias com caixa acoplada 3/6L, cubas/lavatórios, torneiras antivandalismo/monocomando, chuveiros, mictórios.
* **Marmoraria:** Divisórias sob medida para sanitários masculinos, peitoris e bancadas.
* **Forro & Gesso:** Placas drywall RU (resistente à umidade), perfis F530, cantoneiras e acabamentos.
* **Pintura:** Tinta acrílica fosca premium lavável, massa acrílica, seladores e lixas.
* **Caçambas & Serviços:** Caçambas estacionárias 5 m³ e descarte de entulho.

---

## 6. Módulo 3 — Detalhamento Executivo do Projeto por Grupos e Categorias

### 6.1 Parametrização para a Obra ICENV 2026 (Execução Sequencial em 2 Fases)
* **Pasta Oficial de Dados da Obra Piloto:** `G:\Meu Drive\01 Projetos\sistema_de_obras\clientes\icenv_2026`
* **Fase 1 (Projeto Inicial em Execução — Início: 13/10/2026):**
  * **Projeto:** `1ª Fase: Banheiro Casa Pastoral — Obra ICENV 2026` (`proj-icenv-pastoral`)
  * **Ambiente:** `Banheiro Casa Pastoral` (3,3 m² piso | 23 m² paredes revestidas | 7,4 m perímetro)
  * **Mão de Obra Wagner:** R$ 17.000,00 (inclui demolição de beiral externo, remoção de janelas e alvenaria)
  * **Materiais Estimados:** R$ 8.500,00 | Prazo: 3 semanas (13/10 a 02/11/2026)
* **Fase 2 (Projeto Sequencial — Início Previsto: 03/11/2026):**
  * **Projeto:** `2ª Fase: Banheiro Masculino Igreja — Obra ICENV 2026` (`proj-icenv-masculino`)
  * **Ambiente:** `Banheiro Masculino Igreja` (~10 m² piso | 37 m² paredes revestidas | 13 m perímetro)
  * **Mão de Obra Wagner:** R$ 15.500,00 (revisão hidráulica/elétrica completa, 2 bacias, 2 mictórios, divisórias granito)
  * **Materiais Estimados:** R$ 12.825,00 | Prazo: 3 semanas (03/11 a 24/11/2026)

### 6.2 Estrutura de Detalhamento e Gestão de Itens
- **Visual Compacto em Tabela de Engenharia:** Detalhamento em grade densa de alta legibilidade, com colunas dedicadas para Status, Descrição/Especificação Técnica, Fabricante, Ambiente, Quantidade Base, Perda Técnica %, Quantidade Final de Compra, Unidade, Preço Unitário, Subtotal Calculado e Loja/Fornecedor de Cotação.
- **Controle de Status e Evolução das Aquisições:**
  - Alternância rápida com 1 clique diretamente na linha da tabela entre `Planejado` (pendente) e `Comprado`.
  - Painel de progresso com barra visual e métricas dinâmicas: total de itens comprados vs pendentes, valor já executado (R$) e saldo restante a comprar (R$).
- **CRUD Completo de Itens:**
  - **Inclusão:** Conexão direta com a base homologada de materiais (catálogo), preenchendo automaticamente fabricante, preços e unidades, ou cadastro sob demanda.
  - **Alteração:** Edição de quantitativo base, percentual de perda técnica (+5% geral, +10% a +15% para cortes de revestimentos), ambiente de aplicação e preço unitário com recálculo instantâneo.
  - **Exclusão:** Remoção segura de itens com atualização em tempo real dos subtotais e da reserva de contingência.
- **Exportações Especializadas & Impressão de Balcão:**
  - **Lista de Compras / Cotação de Balcão (Impressão A4 Print-Ready):** Layout pautado para levar em depósitos físicos (JER, Telhanorte, Obramax), contendo quantitativos finais com perda, embalagens fechadas calculadas (caixas/sacos), preços de referência e colunas em branco para anotação de preço real, marca disponível e visto do vendedor. Suporta filtros por fornecedor e por itens pendentes.
  - **Lista de Cotação e Aquisição (CSV):** Exportação focada em compras para envio digital a vendedores.
  - **Planilha do Orçamento Executivo (CSV):** Exportação completa para controle gerencial.
  - **Relatório PDF / Impressão Gerencial:** Emissão do prontuário executivo da obra para diretoria e conselho.
- **Canal de Requisição Ágil via N8N (WhatsApp da Obra):**
  - Mestre de obras ou pedreiro envia áudio ou texto no grupo de WhatsApp da obra.
  - Workflow no N8N transcreve e envia para o endpoint de IA do backend, associando os insumos solicitados ao catálogo de materiais e inserindo a requisição na esteira de compras, com confirmação imediata no chat.


---

## 7. Módulo 4 — Controle de Execução e Financeiro

### 7.1 Gestão de Desembolso e Realizado
- **Conversão de Orçamento em Pedidos de Compra:** Agrupamento por fornecedor (ex: emitir lote para JER, lote para Hiper Pedras).
- **Registro Real de Compras:**
  - Número do pedido / Nota Fiscal com anexo da foto do comprovante.
  - Forma de pagamento: À Vista (Pix) ou Cartão Parcelado (valor de cada parcela e data de vencimento).
  - Loja de compra efetiva e valor real praticado.
- **Comparativo Planejado x Realizado:** Desvio absoluto (R$) e percentual (%) por grupo de materiais e consolidado.
- **Alerta de Tendência de Estouro:** Aviso visual quando o valor realizado projetar estouro da reserva técnica (R$ 3.000,00).

### 7.2 Consolidação do Refaturamento Real (Reforma Pastoral 2026 — R$ 19.932,96)
Durante a execução da 1ª fase (Banheiro Casa Pastoral), 8 faturas/comprovantes reais foram emitidos e reconciliados no PostgreSQL 16:

| NF / Documento | Data | Fornecedor Homologado | Valor (R$) | Forma Pgto | Condição / Parcelas | Escopo Faturado | Status |
| :--- | :---: | :--- | :---: | :---: | :---: | :--- | :---: |
| **NF-e 86.007** | 10/10/2026 | Depósito Zumkeller | R$ 4.196,59 | Dinheiro / À Vista | 1x Parcela única | 16 itens brutos: areia, cimento, brita, blocos, vigas, laje H8, tinta emborrachada e frete | **Quitado** ✅ |
| **NF-e 86.006** | 10/10/2026 | Depósito Zumkeller | R$ 46,45 | Dinheiro / À Vista | 1x Parcela única | Plafon LED Sobrepor 24W 6400K Quadrado Ourolux (Área Externa) | **Quitado** ✅ |
| **NF-e 92.041** | 15/10/2026 | Longametragem Ferragens | R$ 52,80 | Dinheiro / À Vista | 1x Parcela única | 24 canaletas cerâmicas baianas para viga de respaldo | **Quitado** ✅ |
| **NF-e 86.653** | 16/10/2026 | Depósito Zumkeller | R$ 710,92 | Dinheiro / À Vista | 1x Parcela única | Tubos soldáveis 50/25 Krona, esgoto 100/75, 20 sc brita e frete | **Quitado** ✅ |
| **NFC-e 53.813** | 17/10/2026 | Telhanorte Marginal Tietê | R$ 3.261,79 | Cartão de Crédito | 1x (Venc: 17/11/2026) | 37 itens: conexões Tigre, registros Deca, metais Docol Nova Logg, pintura Suvinil/Atlas | **Pendente** ⏳ |
| **PED-005576** | 17/10/2026 | Telhanorte Marginal Tietê | R$ 863,54 | Cartão de Crédito | 1x (Venc: 17/11/2026) | 10,10 m² revestimento Fachada Mint 7,5x25cm e frete | **Pendente** ⏳ |
| **PED-005578** | 17/10/2026 | Telhanorte Marginal Tietê | R$ 6.536,46 | Cartão de Crédito | 1x (Venc: 17/11/2026) | Porcelanato Eliane 90x90 (21,87m²), AC-III (13 sc), Bacia Smart Celite, Cuba Icasa, Vitrô Top Sul e frete | **Pendente** ⏳ |
| **OV-1918242567** | 18/10/2026 | Sodimac Dicico Tietê | R$ 4.264,41 | Cartão de Crédito | 6x de R$ 710,73 | 2 Janelas venezianas 6F 100x150cm CRV para dormitórios e frete | **Pendente** ⏳ |
| **TOTAL CONSOLIDADO** | — | — | **R$ 19.932,96** | Mix | **13 Parcelas Totais** | **Quitado à Vista: R$ 5.006,76 (25,1%) \| A Vencer Cartão: R$ 14.926,20 (74,9%)** | — |

---

## 8. Módulo 5 — Acompanhamento Físico e Diário de Obra (RDO)

Integrado ao cronograma de 5 semanas com início em **13/10/2026**:
* **Cronograma de Etapas:**
  1. *Semana 1 (13/10 a 18/10):* Mobilização, caçambas, demolição de revestimentos e alvenaria Casa Pastoral (100% concluída).
  2. *Semana 2 (19/10 a 25/10):* Novas instalações hidráulicas e elétricas; testes de estanqueidade (40% em andamento).
  3. *Semana 3 (26/10 a 01/11):* Regularização de contrapiso, impermeabilização 72h e início de pisos/azulejos.
  4. *Semana 4 (02/11 a 08/11):* Conclusão de revestimentos, forro de gesso, divisórias em granito Hiper Pedras.
  5. *Semana 5 (09/11 a 15/11):* Montagem de louças, torneiras, pintura, vistoria final e termo de entrega.
* **RDO Mobile:** Registro fotográfico diário datado com anotação de efetivo e impedimentos climáticos.

---

## 9. Modelo de Dados Atualizado (Entidades Relacionais)

- **Usuario** (`id`, `nome`, `cargo`, `papel`, `permissao`)
- **Fornecedor / Loja** (`id`, `nome`, `tipo_parceiro`, `especialidade`, `endereco`, `telefone_contato`, `cnpj`, `latitude`, `longitude`)
- **Categoria** (`id`, `classe`, `tipo`, `unidade_padrao`, `fator_embalagem_padrao`)
- **Material** (`id`, `categoria_id`, `descricao`, `fabricante`, `modelo_sku`, `unidade_venda`, `fator_embalagem`, `foto_referencia_url`)
- **Preco_Captura** (`id`, `material_id`, `fornecedor_id`, `preco_vista`, `preco_prazo`, `data_captura`, `usuario_id`)
- **Cliente** (`id`, `nome`, `tipo`, `documento`, `contato_nome`, `telefone`, `email`, `cidade`, `observacoes`)
- **Projeto_Macro** (`id`, `cliente_id`, `nome`, `descricao`, `status`, `pasta_documentos`, `data_inicio`, `data_previsao_fim`)
- **Projeto (Obra)** (`id`, `cliente_id`, `projeto_macro_id`, `codigo_obra`, `nome`, `status`, `tipo_obra`, `endereco_obra`, `responsavel_tecnico`, `mestre_obra`, `regime_contratacao`, `area_total_m2`, `contingencia_percent`, `data_inicio`, `data_previsao_fim`, `orcamento_teto`, `orcamento_mao_obra`, `orcamento_materiais`, `reserva_tecnica`, `observacoes_tecnicas`)
- **Planta_Projeto** (`id`, `projeto_id`, `codigo_prancha`, `titulo`, `disciplina`, `arquivo_url`) & **Versao_Planta** (`id`, `planta_id`, `revisao`, `data_emissao`, `autor_arquiteto`, `aprovador_gestor`, `status`, `notas_alteracao`, `metadados_extracao`)
- **Ambiente** (`id`, `projeto_id`, `nome`, `area_piso`, `area_parede`, `perimetro`, `planta_id`, `versao_planta_id`, `coordenadas_quadrante`)
- **Cenario** (`id`, `projeto_id`, `nome`, `ativo`)
- **Item_Projeto** (`id`, `ambiente_id`, `material_id`, `cenario_id`, `qtd_necessaria_liquida`, `margem_perda_pct`, `qtd_calculada_bruta`, `qtd_embalagem_fechada`, `preco_unitario_estimado`, `status_item`, `substitui_item_id`, `motivo_devolucao`)
- **Servico_MaoDeObra** (`id`, `projeto_id`, `prestador_nome`, `escopo_etapa`, `valor_contratado`, `valor_pago_acumulado`, `status`)
- **Compra** (`id`, `cliente_id`, `projeto_macro_id`, `projeto_id`, `fornecedor_id`, `numero_nf`, `chave_acesso`, `arquivo_hash_sha256`, `arquivo_repositorio_path`, `tipo_documento`, `status_fiscal`, `credito_utilizado`, `compra_origem_id`, `data_compra`, `valor_total`, `valor_desconto_geral`, `valor_frete`, `forma_pagamento`, `quantidade_parcelas`, `foto_nf_url`)
- **Nf_Alocacao_Fase** (`id`, `compra_id`, `projeto_id`, `ambiente_id`, `criterio_split`, `percentual_alocado`, `valor_alocado`)
- **Item_Compra** (`id`, `compra_id`, `item_projeto_id`, `projeto_id`, `alocacao_id`, `material_id`, `descricao_nf`, `qtd_comprada`, `preco_unitario_real`, `qtd_devolvida`, `valor_devolvido`, `status_item_compra`)
- **Item_Devolucao** (`id`, `compra_devolucao_id`, `item_compra_id`, `projeto_id`, `qtd_devolvida`, `valor_unitario_base`, `valor_desconto_proporcional`, `valor_devolvido_liquido`)
- **Credito_Fornecedor** (`id`, `cliente_id`, `fornecedor_id`, `projeto_origem_id`, `compra_origem_id`, `compra_devolucao_id`, `valor_total`, `valor_utilizado`, `saldo_disponivel`, `status`) & **Credito_Aplicacao** (`id`, `credito_id`, `compra_destino_id`, `valor_aplicado`, `data_aplicacao`)
- **Parcela_Pagamento** (`id`, `compra_id`, `numero_parcela`, `data_vencimento`, `valor_parcela`, `status`)
- **Etapa_Obra** (`id`, `projeto_id`, `nome_etapa`, `semana_cronograma`, `status`, `percentual_concluido`)
- **Diario_Obra_RDO** (`id`, `etapa_obra_id`, `data_registro`, `condicoes_climaticas`, `efetivo_pedreiros`, `efetivo_ajudantes`, `atividades_realizadas`, `fotos_urls`)
- **Requisicao_Campo** (`id`, `projeto_id`, `remetente_nome`, `canal`, `texto_original`, `audio_url`, `status`) & **Item_Requisicao** (`id`, `requisicao_id`, `descricao_informal`, `qtd_solicitada`, `unidade_solicitada`, `material_sugerido_id`, `loja_sugerida_id`, `status`)
- **Registro_Auditoria** (`id`, `usuario_id`, `usuario_nome`, `papel`, `acao`, `entidade`, `entidade_id`, `detalhes`, `data_hora`)

---

## 10. Histórico de Evolução do Prontuário (Changelog)

| Versão | Data | Autor / Responsável | Alterações Realizadas |
| :---: | :---: | :---: | :--- |
| **v1.0** | Set/2026 | Equipe Técnica | Criação da concepção inicial e dos 5 módulos teóricos do produto. |
| **v1.1** | 30/09/2026 | Pair Programming / Antigravity | **Extração dos dados reais da Obra ICENV 2024** (R$ 28,4k executados, fornecedores homologados, mix de pagamento à vista/parcelado). |
| **v1.1** | 30/09/2026 | Pair Programming / Antigravity | **Parametrização oficial para a Obra ICENV 2026** (Início: 13/10/2026, 5 semanas, frentes Casa Pastoral + Banheiro Masculino). |
| **v1.1** | 30/09/2026 | Pair Programming / Antigravity | **Evolução do Modelo de Dados:** Inclusão de `Fator_Embalagem`, parcelamento de compras (`Parcela_Pagamento`) e entidade `Servico_MaoDeObra`. |
| **v1.2** | 03/10/2026 | Pair Programming / Antigravity | **Módulo 1 Mobile-First PWA:** Implementação do leitor de etiquetas com OCR multimodal assistido, conversor automático de embalagem em tempo real, endpoints REST (`/materiais`, `/captura/analisar`, `/captura/salvar`) e manifest PWA para instalação direta em celulares. |
| **v2.0** | 19/10/2026 | Pair Programming / Antigravity | **Refatoração Diretor Piloto:** Migração da operação pesada do mobile para Terminal/CLI Agêntico + N8N (pedidos de materiais via grupo WhatsApp por áudio/texto), operação agêntica tripla estratificada para arquitetos (Chat natural sem atrito, IDE com Slash Commands e Terminal CLI), módulo de impressão de lista de compras para balcão, controle e versionamento de pranchas arquitetônicas, e PWA redefinido como painel executivo macro. |
| **v2.2** | 19/10/2026 | Pair Programming / Antigravity | **Consolidação do Refaturamento & Migração PostgreSQL 16:** Hidratação completa e reconciliação das 8 faturas reais (R$ 19.932,96) com 13 parcelas, unificação relacional dos 3 projetos (`proj-icenv-pastoral`, `proj-icenv-masculino`, `proj-icenv-2024`) com 88 itens de WBS, design system de engenharia v2.2 (Dark Theme `#0b0f19`, tabular-nums, Sidebar categorizada, Lightbox) e parametrização para auditoria SQL via DBeaver Desktop. |
| **v3.0** | 23/10/2026 | Pair Programming / Antigravity | **Automação Agêntica de Canteiro & WhatsApp Inbound:** Integração Evolution API v2 + n8n (`LTaP8RbG4OgBQEWz`), ingestão automática para `requisicao_campo`/`item_requisicao` no PostgreSQL, painel em tempo real com polling de 15s em `MobileCanteiroScreen.tsx` e remoção da rotina *"Recarregar Piloto"*. |
| **v3.1** | 23–27/11/2026 | Pair Programming / Antigravity | **Arquitetura Multi-Nível & Isolamento por Obra:** Hierarquia `Cliente → ProjetoMacro → Obras`, `CockpitScreen.tsx`, `ObraControlesScreen.tsx`, `ClientsScreen.tsx`, navegação estratificada em 3 zonas, persistência bidirecional PostgreSQL em `apiService.ts` (`/clientes`, `/projetos-macro`, `/cockpit/distribuicao`, `PUT /projetos/{id}`, `/projetos/{id}/plantas`), isolamento estrito por `projetoId` (`BlueprintsScreen.tsx`, `ExecutiveDashboardScreen.tsx`, `MobileCanteiroScreen.tsx`) e stack Docker Dev local (`docker-compose.dev.yml` + `dev-sync.ps1`). |
| **v3.2** | 28/11/2026 | Pair Programming / Antigravity | **Repositório Único de NFs, Split Multi-Fases, Devoluções Parciais por Item & Crédito em Loja:** Criação de `NfRepositoryScreen.tsx`, `NfSplitModal.tsx`, `PaymentConditionControl.tsx`, `DevolucaoCreditoModal.tsx` e `NfItensExpandPanel.tsx`; tabelas `nf_alocacao_fase`, `item_devolucao`, `credito_fornecedor` e `credito_aplicacao`; regra de devolução parcial com crédito proporcional (preservando frete realizado e parcelas originais da NF) + exclusão da composição/preço WBS; reconciliação das 23 NFs reais ICENV (`R$ 39.926,04` brutos, `R$ 956,44` devoluções, `R$ 38.969,60` líquido). |




