# 🗄️ Modelo de Dados e Arquitetura Relacional — Sistema de Obras

Este documento descreve as entidades, relacionamentos, chaves e tipos de dados do **Sistema de Obras** na arquitetura **Backend-First** com **PostgreSQL 16** como fonte única da verdade (estado gerenciado no frontend via `@tanstack/react-query` e sessão de UI em `sessionStorage`).

---

## 1. Diagrama Entidade-Relacionamento (ERD)

```mermaid
erDiagram
    CLIENTE ||--o{ PROJETO_MACRO : "possui"
    CLIENTE ||--o{ PROJETO : "contrata"
    PROJETO_MACRO ||--o{ PROJETO : "agrupa_obras"
    USUARIO ||--o{ PRECO_CAPTURA : "registra"
    USUARIO ||--o{ REGISTRO_AUDITORIA : "audita"
    FORNECEDOR ||--o{ PRECO_CAPTURA : "oferece"
    FORNECEDOR ||--o{ COMPRA : "emite"
    CLASSE_MATERIAL ||--o{ CATEGORIA : "agrupa"
    CLASSE_MATERIAL ||--o{ ITEM_PROJETO : "classifica_wbs"
    CLASSE_MATERIAL ||--o{ ITEM_COMPRA : "classifica_nf"
    CATEGORIA ||--o{ MATERIAL : "classifica"
    MATERIAL ||--o{ PRECO_CAPTURA : "possui_historico"
    MATERIAL ||--o{ ITEM_PROJETO : "e_alocado"
    MATERIAL ||--o{ ITEM_COMPRA : "e_comprado"
    PROJETO ||--o{ AMBIENTE : "possui"
    PROJETO ||--o{ CENARIO : "contem"
    PROJETO ||--o{ SERVICO_MAO_OBRA : "contrata"
    PROJETO ||--o{ ETAPA_OBRA : "cronograma"
    PROJETO ||--o{ PLANTA_PROJETO : "documenta"
    PROJETO ||--o{ REQUISICAO_CAMPO : "recebe_pedidos"
    PROJETO ||--o{ COMPRA : "aloca_desembolso"
    PLANTA_PROJETO ||--o{ VERSAO_PLANTA : "versiona"
    AMBIENTE ||--o{ ITEM_PROJETO : "especifica"
    AMBIENTE }o--|| PLANTA_PROJETO : "referencia_prancha"
    AMBIENTE }o--|| VERSAO_PLANTA : "revisao_ativa"
    CENARIO ||--o{ ITEM_PROJETO : "variavel_cenario"
    CLIENTE ||--o{ COMPRA : "repositorio_fiscal"
    COMPRA ||--o{ NF_ALOCACAO_FASE : "rateia_por_obra"
    PROJETO ||--o{ NF_ALOCACAO_FASE : "recebe_alocacao"
    COMPRA ||--o{ ITEM_COMPRA : "detalha"
    ITEM_COMPRA ||--o{ ITEM_DEVOLUCAO : "registra_devolucao"
    COMPRA ||--o{ PARCELA_PAGAMENTO : "desembolso"
    FORNECEDOR ||--o{ CREDITO_FORNECEDOR : "emite_credito"
    CREDITO_FORNECEDOR ||--o{ CREDITO_APLICACAO : "abate_em"
    ETAPA_OBRA ||--o{ DIARIO_OBRA_RDO : "registros"
    REQUISICAO_CAMPO ||--o{ ITEM_REQUISICAO : "itens_solicitados"
```

---

## 2. Dicionário de Dados Detalhado

### 2.1 Módulo Suprimentos e Catálogo

#### Tabela: `fornecedor`
Representa lojas, home centers, depósitos e prestadores comerciais.
* `id` (UUID / INTEGER PRIMARY KEY): Identificador único.
* `nome` (VARCHAR(150) NOT NULL): Razão Social ou Nome Fantasia (ex: "JER Depósito", "Hiper Pedras").
* `tipo_parceiro` (VARCHAR(50)): Depósito de Bairro, Home Center, Marmoraria, Gesso, Elétrica.
* `cnpj` (VARCHAR(20)): Cadastro nacional de pessoa jurídica (opcional).
* `telefone_contato` (VARCHAR(30)): WhatsApp ou telefone de vendas.
* `endereco` (TEXT): Endereço físico da filial.
* `latitude` / `longitude` (DECIMAL(10,8)): Coordenadas GPS para detecção automática de loja no app.

#### Tabela: `classe_material`
Catálogo canônico de 11 classes ordenadas (`ordem 10..110`) compartilhado por Taxonomia, Orçamento WBS, Conciliação de NFs e Relatório Executivo PDF.
* `id` (INTEGER PRIMARY KEY AUTOINCREMENT)
* `nome` (VARCHAR(80) UNIQUE NOT NULL): Ex: "Caçambas & Serviços Preliminares", "Esquadrias & Vidraçaria", "Materiais Diversos".
* `slug` (VARCHAR(80) UNIQUE NOT NULL)
* `ordem` (INTEGER NOT NULL): Ordenação construtiva canônica (10 a 110).
* `icone` (VARCHAR(40), opcional)
* `eh_diversos` (BOOLEAN NOT NULL DEFAULT FALSE): Índice único parcial garantindo exatamente 1 classe padrão provisionável (`Materiais Diversos`).
* `ativo` (BOOLEAN NOT NULL DEFAULT TRUE)
* `criado_em` (TIMESTAMP)

#### Tabela: `migracao_aplicada`
Registro idempotente de migrações controladas únicas (ex: `m001_taxonomia_unica_e_saneamento_icenv`).
* `codigo` (VARCHAR(80) PRIMARY KEY)
* `aplicado_em` (TIMESTAMP NOT NULL)
* `detalhes` (JSON, opcional)

#### Tabela: `categoria`
Taxonomia Nível 2 vinculada à tabela canônica `classe_material`.
* `id` (INTEGER PRIMARY KEY AUTOINCREMENT)
* `classe_id` (FK -> classe_material.id ON DELETE RESTRICT, indexado)
* `classe` (VARCHAR(80) NOT NULL): Nome normalizado da classe pai (compatibilidade).
* `subgrupo` (VARCHAR(100), opcional): Agrupamento visual opcional dentro da classe (ex: "Esquadrias", "Vidraçaria").
* `tipo` (VARCHAR(100) NOT NULL): Ex: "Porcelanato Retificado", "Janelas e Venezianas".
* `unidade_padrao` (VARCHAR(30) NOT NULL): m², un, saco, barra, rolo, m³.
* `fator_embalagem_padrao` (DECIMAL(10,3) DEFAULT 1.000): Cobertura padrão por unidade comercial.

#### Tabela: `material`
Catálogo unificado de itens técnicos.
* `id` (UUID / INTEGER PRIMARY KEY)
* `categoria_id` (FK -> categoria.id)
* `descricao` (VARCHAR(255) NOT NULL): Nome comercial padronizado do item.
* `fabricante` (VARCHAR(100)): Marca do produto (ex: Portobello, Tigre, Votoran).
* `modelo_sku` (VARCHAR(100)): Código de barras (EAN), referência de fábrica ou SKU de gôndola.
* `unidade_venda` (VARCHAR(20) NOT NULL): Como a loja comercializa (ex: "caixa", "un", "saco 50kg").
* `fator_embalagem` (DECIMAL(10,3) DEFAULT 1.000): Quantidade consumível por embalagem (ex: 2.14 m² por caixa de porcelanato).
* `foto_referencia_url` (TEXT): Imagem padrão do produto ou etiqueta.

#### Tabela: `preco_captura`
Histórico de coletas e cotações realizadas em lojas físicas ou virtuais.
* `id` (UUID / INTEGER PRIMARY KEY)
* `material_id` (FK -> material.id)
* `fornecedor_id` (FK -> fornecedor.id)
* `preco_vista` (DECIMAL(12,2) NOT NULL): Preço à vista (Pix, débito ou dinheiro).
* `preco_prazo` (DECIMAL(12,2)): Preço anunciado a prazo/cartão.
* `preco_por_embalagem` (DECIMAL(12,2), opcional): Valor fechado por caixa/galão/saco.
* `cobertura_por_embalagem` (DECIMAL(10,3), opcional): Rendimento por embalagem.
* `observacoes` (TEXT, opcional): Notas da captura/cotação.
* `data_captura` (TIMESTAMP NOT NULL): Data e hora da verificação.
* `usuario_id` (FK -> usuario.id): Responsável pela coleta.
* `foto_etiqueta_url` (TEXT): Foto original da gôndola para auditoria visual.

---

### 2.2 Módulo de Clientes, Projetos Macro, Obras, Ambientes e Cenários

#### Tabela: `cliente`
Contratante ou proprietário que agrupa projetos e obras no Cockpit.
* `id` (VARCHAR(36) PRIMARY KEY)
* `nome` (VARCHAR(150) NOT NULL): Razão social ou nome do cliente.
* `tipo` (VARCHAR(50)): "Institucional", "Residencial", "Comercial", "Pessoal".
* `documento` (VARCHAR(30)): CPF/CNPJ.
* `contato_nome`, `telefone`, `email`, `cidade`, `observacoes`.

#### Tabela: `projeto_macro`
Projeto agrupador pertencente a um cliente, capaz de conter múltiplas obras independentes.
* `id` (VARCHAR(36) PRIMARY KEY)
* `cliente_id` (FK -> cliente.id)
* `nome` (VARCHAR(150) NOT NULL): Ex: "Reforma & Expansão Sanitária ICENV 2026".
* `status` (VARCHAR(30)): "Planejamento", "Em Andamento", "Concluído", "Pausado".
* `pasta_documentos` (TEXT), `data_inicio` (DATE), `data_previsao_fim` (DATE).

#### Tabela: `projeto` (Obra)
Cada obra individual dentro de um projeto, com suas próprias características, controles, engenharia, cronograma, orçamento e compras.
* `id` (UUID / VARCHAR(36) PRIMARY KEY)
* `cliente_id` (FK -> cliente.id)
* `projeto_macro_id` (FK -> projeto_macro.id)
* `codigo_obra` (VARCHAR(30)): Código identificador (ex: "OBRA-01", "OBRA-02").
* `nome` (VARCHAR(150) NOT NULL): Ex: "1ª Fase: Banheiro Casa Pastoral".
* `status` (VARCHAR(30)): "Planejamento", "Em Execução", "Concluído", "Pausado".
* `tipo_obra` (VARCHAR(60)), `endereco_obra` (TEXT), `responsavel_tecnico` (VARCHAR(120)), `mestre_obra` (VARCHAR(120)), `regime_contratacao` (VARCHAR(60)).
* `area_total_m2` (DECIMAL(10,2)), `contingencia_percent` (DECIMAL(5,2) DEFAULT 10.00).
* `data_inicio` (DATE): Data oficial de início (ex: 2026-10-13).
* `data_previsao_fim` (DATE): Prazo estimado (ex: 2026-11-15).
* `orcamento_teto`, `orcamento_mao_obra`, `orcamento_materiais`, `reserva_tecnica` (DECIMAL(14,2)).
* `observacoes_tecnicas` (TEXT).

#### Tabela: `ambiente`
Frentes de obra ou cômodos individuais.
* `id` (VARCHAR(36) PRIMARY KEY)
* `projeto_id` (FK -> projeto.id)
* `nome` (VARCHAR(100) NOT NULL): Ex: "Banheiro Casa Pastoral", "Banheiro Masculino Igreja".
* `area_piso` (DECIMAL(10,2)): Área em m² de piso.
* `area_parede` (DECIMAL(10,2)): Área em m² de paredes revestidas.
* `perimetro` (DECIMAL(10,2)): Medida linear para rodapés e soleiras.
* `planta_id` (FK -> planta_projeto.id, opcional)
* `versao_planta_id` (FK -> versao_planta.id, opcional)
* `coordenadas_quadrante` (VARCHAR(100)): Localização em eixo/quadrante da prancha.

#### Tabela: `cenario`
Permite comparações de custo (ex: "Opção Standard" vs "Opção Premium").
* `id` (UUID / INTEGER PRIMARY KEY)
* `projeto_id` (FK -> projeto.id)
* `nome` (VARCHAR(50) NOT NULL): Nome do cenário.
* `ativo` (BOOLEAN DEFAULT TRUE): Cenário atualmente selecionado como base.

#### Tabela: `item_projeto`
Especificação dos insumos por ambiente e cenário.
* `id` (UUID / INTEGER PRIMARY KEY)
* `ambiente_id` (FK -> ambiente.id)
* `material_id` (FK -> material.id)
* `cenario_id` (FK -> cenario.id)
* `classe_id` (FK -> classe_material.id ON DELETE SET NULL, opcional, indexado)
* `classe_nome` (VARCHAR(80), opcional)
* `qtd_necessaria_liquida` (DECIMAL(10,2)): Quantidade exata de projeto.
* `margem_perda_pct` (DECIMAL(5,2) DEFAULT 10.00): % adicional para corte e quebra.
* `qtd_calculada_bruta` (DECIMAL(10,2)): Quantidade com margem de perda.
* `qtd_embalagem_fechada` (INTEGER): Número de caixas/sacos arredondados para cima.
* `preco_unitario_estimado` (DECIMAL(12,2)): Preço de referência para o orçamento.
* `status_item` (VARCHAR(30) DEFAULT 'ativo'): `'ativo'`, `'devolvido'` ou `'substituido'` (itens devolvidos/substituídos são zerados na composição e no preço WBS).
* `substitui_item_id` (FK -> item_projeto.id, opcional): Vínculo com o item original substituído.
* `motivo_devolucao` (TEXT, opcional): Justificativa técnica/comercial da devolução ou troca.

---

### 2.3 Módulo Financeiro, Compras e Mão de Obra

#### Tabela: `servico_mao_obra`
Contratos e medições de mão de obra.
* `id` (UUID / INTEGER PRIMARY KEY)
* `projeto_id` (FK -> projeto.id)
* `prestador_nome` (VARCHAR(120) NOT NULL): Ex: "Wagner".
* `escopo_etapa` (VARCHAR(200)): Ex: "Demolição e assentamento Banheiro Casa Pastoral".
* `valor_contratado` (DECIMAL(12,2) NOT NULL)
* `valor_pago_acumulado` (DECIMAL(12,2) DEFAULT 0.00)
* `status` (VARCHAR(30)): "A Iniciar", "Em Andamento", "Medido", "Concluído".

#### Tabela: `compra`
Aquisições reais realizadas para a obra e documentos fiscais do repositório do cliente.
* `id` (VARCHAR(36) PRIMARY KEY)
* `cliente_id` (FK -> cliente.id, opcional): Vínculo global ao repositório do cliente (suporta NFs compartilhadas entre obras).
* `projeto_macro_id` (FK -> projeto_macro.id, opcional)
* `projeto_id` (FK -> projeto.id, opcional)
* `fornecedor_id` (FK -> fornecedor.id)
* `numero_nf` (VARCHAR(50)): Número da nota fiscal, NFC-e ou pedido.
* `chave_acesso` (VARCHAR(60), opcional): Chave fiscal de 44 dígitos.
* `arquivo_hash_sha256` (VARCHAR(64), opcional): Impressão digital para deduplicação no repositório `04. Rep_NFs`.
* `arquivo_repositorio_path` (TEXT, opcional): Caminho relativo do comprovante PDF/imagem no repositório do cliente.
* `tipo_documento` (VARCHAR(30) DEFAULT 'compra'): `'compra'` ou `'devolucao_credito'`.
* `status_fiscal` (VARCHAR(30) DEFAULT 'ativa'): `'ativa'`, `'devolvida_parcial'`, `'devolvida_credito'` ou `'estornada'`.
* `credito_utilizado` (DECIMAL(12,2) DEFAULT 0.00): Valor abatido nesta compra com créditos em loja.
* `compra_origem_id` (FK -> compra.id, opcional): Nota original referenciada por uma nota de devolução.
* `data_compra` (DATE NOT NULL)
* `valor_total` (DECIMAL(12,2) NOT NULL)
* `valor_desconto_geral` (DECIMAL(12,2) DEFAULT 0.00): Desconto concedido no balcão.
* `valor_frete` (DECIMAL(12,2) DEFAULT 0.00)
* `forma_pagamento` (VARCHAR(30)): `"A Vista"`, `"Pix"`, `"Cartao Credito"`, `"Boleto"`, `"credito_loja"`.
* `quantidade_parcelas` (INTEGER DEFAULT 1)
* `foto_nf_url` (TEXT): Anexo digital do cupom/NF.
* `observacoes` (TEXT), `criado_em` (TIMESTAMP).

#### Tabela: `nf_alocacao_fase`
Rateio físico-financeiro de uma NF ou cupom entre uma ou mais obras/fases (`OBRA-01`, `OBRA-02`, etc.).
* `id` (VARCHAR(36) PRIMARY KEY)
* `compra_id` (FK -> compra.id ON DELETE CASCADE)
* `projeto_id` (FK -> projeto.id ON DELETE CASCADE)
* `ambiente_id` (FK -> ambiente.id, opcional)
* `criterio_split` (VARCHAR(30) DEFAULT 'unico'): `'unico'`, `'percentual'`, `'valor_manual'`, `'por_item'`.
* `percentual_alocado` (DECIMAL(6,3) DEFAULT 100.000)
* `valor_alocado` (DECIMAL(12,2) NOT NULL)
* `observacoes` (TEXT, opcional)
* `criado_em` (TIMESTAMP)

#### Tabela: `parcela_pagamento`
Detalhamento do fluxo de caixa e vencimentos de parcelas.
* `id` (UUID / INTEGER PRIMARY KEY)
* `compra_id` (FK -> compra.id)
* `numero_parcela` (INTEGER NOT NULL): 1, 2, 3...
* `data_vencimento` (DATE NOT NULL)
* `valor_parcela` (DECIMAL(12,2) NOT NULL)
* `data_pagamento_efetivo` (DATE): Data em que a tesouraria quitou a parcela.
* `status` (VARCHAR(20)): "Pendente", "Pago", "Atrasado".

#### Tabela: `item_compra`
Relação de itens contidos em cada compra (fechando o Planejado vs Realizado e devoluções por item).
* `id` (UUID / INTEGER PRIMARY KEY)
* `compra_id` (FK -> compra.id)
* `item_projeto_id` (FK -> item_projeto.id, opcional caso seja compra avulsa)
* `projeto_id` (FK -> projeto.id, opcional): Obra de alocação específica do item quando a NF é compartilhada.
* `alocacao_id` (FK -> nf_alocacao_fase.id, opcional)
* `material_id` (FK -> material.id)
* `classe_id` (FK -> classe_material.id ON DELETE SET NULL, opcional, indexado)
* `classe_classificacao` (VARCHAR(80), opcional): Classe canônica associada ao item faturado.
* `descricao_nf` (VARCHAR(255), opcional): Descrição literal impressa no cupom/DANFE.
* `qtd_comprada` (DECIMAL(10,2) NOT NULL)
* `preco_unitario_real` (DECIMAL(12,2) NOT NULL)
* `qtd_devolvida` (DECIMAL(10,2) DEFAULT 0.00)
* `valor_devolvido` (DECIMAL(12,2) DEFAULT 0.00)
* `status_item_compra` (VARCHAR(30) DEFAULT 'ativo'): `'ativo'`, `'devolvido_parcial'` ou `'devolvido'`.

#### Tabela: `item_devolucao`
Detalhamento item a item das devoluções integrais ou parciais vinculadas a uma nota de crédito.
* `id` (VARCHAR(36) PRIMARY KEY)
* `compra_devolucao_id` (FK -> compra.id ON DELETE CASCADE)
* `item_compra_id` (FK -> item_compra.id ON DELETE CASCADE)
* `projeto_id` (FK -> projeto.id, opcional)
* `qtd_devolvida` (DECIMAL(10,2) NOT NULL)
* `valor_unitario_base` (DECIMAL(12,2) NOT NULL)
* `valor_desconto_proporcional` (DECIMAL(12,2) DEFAULT 0.00)
* `valor_devolvido_liquido` (DECIMAL(12,2) NOT NULL)
* `criado_em` (TIMESTAMP)

#### Tabela: `credito_fornecedor`
Saldo de crédito gerado em loja a partir de devoluções para abatimento em compras futuras no mesmo fornecedor.
* `id` (VARCHAR(36) PRIMARY KEY)
* `cliente_id` (FK -> cliente.id, opcional)
* `fornecedor_id` (FK -> fornecedor.id)
* `projeto_origem_id` (FK -> projeto.id, opcional)
* `compra_origem_id` (FK -> compra.id, opcional)
* `compra_devolucao_id` (FK -> compra.id, opcional)
* `valor_total` (DECIMAL(12,2) NOT NULL)
* `valor_utilizado` (DECIMAL(12,2) DEFAULT 0.00)
* `saldo_disponivel` (DECIMAL(12,2) NOT NULL)
* `status` (VARCHAR(30) DEFAULT 'disponivel'): `'disponivel'`, `'parcial'`, `'utilizado'`, `'cancelado'`.
* `observacoes` (TEXT, opcional)
* `criado_em` (TIMESTAMP)

#### Tabela: `credito_aplicacao`
Registro de uso de créditos disponíveis no pagamento de novas compras.
* `id` (VARCHAR(36) PRIMARY KEY)
* `credito_id` (FK -> credito_fornecedor.id ON DELETE CASCADE)
* `compra_destino_id` (FK -> compra.id ON DELETE CASCADE)
* `valor_aplicado` (DECIMAL(12,2) NOT NULL)
* `data_aplicacao` (DATE)
* `criado_em` (TIMESTAMP)

---

### 2.4 Módulo de Execução e Canteiro (RDO)

#### Tabela: `etapa_obra`
Estrutura do cronograma semanal (WBS/EAP).
* `id` (UUID / INTEGER PRIMARY KEY)
* `projeto_id` (FK -> projeto.id)
* `nome_etapa` (VARCHAR(100)): Ex: "Semana 1: Demolição e Beiral".
* `data_inicio_prevista` (DATE)
* `data_fim_prevista` (DATE)
* `percentual_concluido` (INTEGER DEFAULT 0)
* `status` (VARCHAR(30)): "Não Iniciada", "Em Andamento", "Concluída".

#### Tabela: `diario_obra_rdo`
Relatório Diário de Obra preenchido no canteiro.
* `id` (UUID / INTEGER PRIMARY KEY)
* `etapa_obra_id` (FK -> etapa_obra.id)
* `data_registro` (DATE NOT NULL)
* `condicoes_climaticas` (VARCHAR(30)): "Bom", "Chuva", "Nublado".
* `efetivo_pedreiros` (INTEGER DEFAULT 0)
* `efetivo_ajudantes` (INTEGER DEFAULT 0)
* `atividades_realizadas` (TEXT NOT NULL)
* `ocorrencias_imprevistos` (TEXT)
* `fotos_urls` (JSON / TEXT): Array de links das fotos do dia.

---

### 2.5 Módulo de Plantas e Versionamento de Pranchas

#### Tabela: `planta_projeto`
Cadastro de pranchas, memoriais e disciplinas de engenharia/arquitetura.
* `id` (UUID PRIMARY KEY)
* `projeto_id` (FK -> projeto.id)
* `codigo_prancha` (VARCHAR(50) NOT NULL): Ex: "ARQ-01", "HID-01", "ELE-01".
* `titulo` (VARCHAR(200) NOT NULL): Nome formal da prancha.
* `disciplina` (VARCHAR(50)): "Arquitetura", "Hidráulica", "Elétrica", "Estrutural".
* `arquivo_url` (TEXT): Caminho ou link do arquivo PDF vetorial.
* `criado_em` (TIMESTAMP)

#### Tabela: `versao_planta`
Histórico de revisões das pranchas (controle de R00, R01, As-Built).
* `id` (UUID PRIMARY KEY)
* `planta_id` (FK -> planta_projeto.id)
* `revisao` (VARCHAR(20) NOT NULL): "R00", "R01", "R02", "R_ASBUILT".
* `data_emissao` (DATE NOT NULL)
* `autor_arquiteto` (VARCHAR(120)): Nome do profissional que emitiu.
* `aprovador_gestor` (VARCHAR(120)): Gestor que homologou a revisão.
* `status` (VARCHAR(30)): "Vigente", "Em Revisão", "Superada".
* `arquivo_pdf_url` (TEXT): Anexo da revisão específica.
* `notas_alteracao` (TEXT): O que mudou em relação à versão anterior.
* `metadados_extracao` (JSON): Cotas, áreas de piso/parede e acabamentos extraídos por IA.

---

### 2.6 Módulo de Requisições de Campo (WhatsApp / N8N)

#### Tabela: `requisicao_campo`
Registros de pedidos enviados pelo mestre de obras via áudio ou texto de WhatsApp.
* `id` (UUID PRIMARY KEY)
* `projeto_id` (FK -> projeto.id)
* `remetente_nome` (VARCHAR(120) NOT NULL): Ex: "Wagner (Mestre de Obras)".
* `canal` (VARCHAR(50)): "WhatsApp / N8N", "Chat Web", "Terminal CLI".
* `texto_original` (TEXT NOT NULL): Mensagem original ou transcrição de áudio.
* `audio_url` (TEXT): Link do áudio original no storage.
* `status` (VARCHAR(30)): "Recebido", "Processado", "Aprovado", "Rejeitado".
* `data_requisicao` (TIMESTAMP)

#### Tabela: `item_requisicao`
Itens individuais extraídos e mapeados a partir da mensagem.
* `id` (UUID PRIMARY KEY)
* `requisicao_id` (FK -> requisicao_campo.id)
* `descricao_informal` (VARCHAR(255) NOT NULL): Termo coloquial usado em obra.
* `qtd_solicitada` (DECIMAL(10,2))
* `unidade_solicitada` (VARCHAR(30))
* `material_sugerido_id` (FK -> material.id): Item correspondente no catálogo canônico.
* `loja_sugerida_id` (FK -> fornecedor.id): Loja parceira recomendada.
* `status` (VARCHAR(30)): "Pendente", "Homologado", "Comprado".

---

### 2.7 Módulo de Governança e Auditoria RBAC

#### Tabela: `registro_auditoria`
Trilha de auditoria append-only para conformidade entre arquitetos e gestores.
* `id` (UUID PRIMARY KEY)
* `usuario_id` (VARCHAR(36)): ID do usuário se autenticado.
* `usuario_nome` (VARCHAR(120)): Nome do operador.
* `papel` (VARCHAR(50)): "gestor", "arquiteto", "mestre_obras", "cliente".
* `acao` (VARCHAR(100)): Ex: "upload_planta", "revisao_especificacao", "registro_compra_nf".
* `entidade` (VARCHAR(80)): Nome da tabela impactada.
* `entidade_id` (VARCHAR(36)): ID do registro alterado.
* `detalhes` (JSON): Dados contextuais da alteração.
* `data_hora` (TIMESTAMP)