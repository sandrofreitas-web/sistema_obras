# Prontuário do Produto — App de Materiais de Construção e Reformas

## 1. Visão Geral

**Objetivo do produto:** aplicativo que permite ao usuário fotografar etiquetas de materiais em lojas físicas, extrair automaticamente dados do produto (fabricante, modelo, preço, loja), organizar esses itens em uma base categorizada, usá-los para montar orçamentos e simulações de projetos de reforma/construção, e depois acompanhar a execução financeira (e, futuramente, física) da obra.

**Proposta de valor:** eliminar a dispersão de informação (fotos soltas, planilhas manuais, orçamentos em papel) e criar um fluxo único: **captura → catalogação → decisão de projeto → orçamento → execução/controle**.

---

## 2. Escopo por Fase

| Fase | Entregável | Status |
|---|---|---|
| **Fase 1 — MVP** | Captura de etiquetas + base de materiais categorizada | Núcleo do produto |
| **Fase 2** | Montagem de projeto + simulações de orçamento | Depende da Fase 1 |
| **Fase 3** | Controle de custos da obra (execução) | Depende da Fase 2 |
| **Fase 4 (futuro)** | Módulo de acompanhamento físico da obra | Escalável, desenhado desde já na arquitetura |

---

## 3. Módulo 1 — Captura e Cadastro de Materiais

### 3.1 Fluxo de captura
1. Usuário fotografa a etiqueta do produto na loja (uma ou mais fotos: etiqueta de preço, embalagem, código de barras).
2. OCR + visão computacional extraem candidatos a:
   - Fabricante/marca
   - Modelo/referência/SKU
   - Preço (e unidade de venda: m², caixa, un, kg, litro)
   - Nome da loja (via geolocalização + confirmação manual, ou leitura de logotipo/nota)
   - Código de barras/EAN (se legível)
3. Tela de confirmação/edição — usuário valida ou corrige os campos extraídos antes de salvar (o OCR nunca deve gravar sem confirmação humana no MVP).
4. Item é salvo na base pessoal do usuário, vinculado à categoria sugerida automaticamente (com opção de corrigir).

### 3.2 Campos do item de material
- Foto(s) original(is)
- Classe / Categoria / Tipo (ver taxonomia no item 4)
- Fabricante
- Modelo/referência
- Preço capturado + data da captura
- Unidade de medida/venda
- Loja + endereço/cidade
- Observações livres
- Status: *catálogo* (só referência) vs *selecionado para projeto*

### 3.3 Requisitos não funcionais deste módulo
- Funcionar offline na captura (fila de sincronização quando reconectar) — cenário comum de loja sem sinal.
- Histórico de preços por item/modelo (permite comparar preço do mesmo produto em lojas/datas diferentes).
- Deduplicação: alertar se um modelo já existe na base (evitar cadastro repetido).

---

## 4. Módulo 2 — Base de Dados e Taxonomia

Estrutura hierárquica: **Classe → Categoria → Tipo → Item**

Exemplos de estrutura (ajustável e expansível pelo usuário):

- **Revestimento**
  - Piso: porcelanato, laminado, vinílico, cerâmico
  - Parede: azulejo, pastilha, papel de parede
  - Externo: deck, pedra natural
- **Marcenaria**
  - Armários planejados, portas, rodapés, bancadas, ferragens
- **Elétrica**
  - Fiação, disjuntores, tomadas/interruptores, luminárias, quadros
- **Hidráulica**
  - Tubulações, metais/louças sanitárias, aquecimento
- **Pintura**
  - Tintas, texturas, vernizes, massa corrida
- **Esquadrias**
  - Portas, janelas, box de vidro
- **Estrutura/Alvenaria**
  - Cimento, tijolo, ferragem estrutural, argamassa

> A taxonomia deve ser **configurável** (tabela mestre editável), não hard-coded — permite adicionar novas classes sem alteração de código.

---

## 5. Módulo 3 — Montagem de Projeto e Orçamento

### 5.1 Conceito
Um **Projeto** (ex: "Reforma Cozinha", "Casa Nova — Bloco A") agrupa ambientes, e cada ambiente recebe itens selecionados da base de materiais.

### 5.2 Estrutura
Projeto → Ambiente (cozinha, banheiro, sala...) → Categoria → Item selecionado → Quantidade estimada

### 5.3 Funcionalidades
- **Seleção de itens**: puxar da base de materiais já cadastrada (ou cadastrar novo direto no fluxo do projeto).
- **Cálculo de quantidade**: campo de área/metragem por ambiente × item, com sugestão de perda técnica (ex: +10% em revestimento).
- **Simulações comparativas**: permitir criar 2+ cenários do mesmo projeto (ex: "opção econômica" vs "opção premium") trocando itens e comparando o total.
- **Orçamento consolidado**: soma por categoria, por ambiente e total geral, com margem de contingência configurável (%).
- **Exportação**: gerar PDF/planilha do orçamento por cenário.

---

## 6. Módulo 4 — Controle de Custos da Obra (execução)

Ativado após a definição do projeto e início das aquisições.

### 6.1 Funcionalidades
- Converter itens do orçamento aprovado em **itens de compra planejada**.
- Registrar aquisições reais: data, valor pago, quantidade, nota fiscal (foto/anexo).
- Comparativo **Planejado x Realizado** por categoria e por item (desvio em R$ e %).
- Curva de desembolso ao longo do tempo (planejado vs realizado), para visualizar ritmo financeiro da obra.
- Alertas de estouro de orçamento por categoria.

### 6.2 Indicadores sugeridos
- % do orçamento executado
- Desvio acumulado (R$ e %)
- Custo médio por m² (por categoria e geral) — útil para comparar entre projetos futuros

---

## 7. Módulo 5 (Futuro) — Acompanhamento Físico da Obra

Desenhado para ser plugado sem redesenho estrutural do sistema:

- Cronograma físico (etapas/tarefas por ambiente, com % de avanço)
- Curva S (físico x financeiro) cruzando este módulo com o Módulo 4
- Registro fotográfico datado por etapa/ambiente
- Vínculo etapa física → itens de material consumidos naquela etapa

**Requisito de arquitetura hoje:** o modelo de dados de Projeto/Ambiente já deve prever uma entidade "Etapa" (mesmo vazia/não usada no MVP) para não exigir migração estrutural depois.

---

## 8. Modelo de Dados (entidades principais)

- **Usuário**
- **Material** (fabricante, modelo, categoria, unidade, fotos, histórico de preço)
- **Preço_Captura** (material, preço, loja, data — histórico N:1 com Material)
- **Loja** (nome, endereço, geolocalização)
- **Categoria** (classe, categoria, tipo — tabela hierárquica configurável)
- **Projeto** (nome, status, data início)
- **Ambiente** (projeto_id, nome, área/metragem)
- **Item_Projeto** (ambiente_id, material_id, quantidade, cenário_id)
- **Cenário** (projeto_id, nome — para simulações comparativas)
- **Compra** (item_projeto_id, valor pago, data, nota fiscal, fornecedor)
- **Etapa** (projeto_id, nome, % avanço) — *reservado para módulo futuro*

---

## 9. Considerações Técnicas

- **OCR/IA**: usar serviço de visão computacional com extração estruturada (ex: modelo multimodal) + camada de validação humana obrigatória no MVP, já que etiquetas variam muito de layout entre lojas.
- **Offline-first** na captura, com fila de sincronização.
- **Fotos**: armazenamento em nuvem com compressão, vinculadas ao item.
- **Multiplataforma**: mobile é prioritário (captura em loja), mas orçamento/gestão de projeto pode ter versão web/desktop para telas maiores.
- **Escalabilidade da taxonomia e do modelo de dados**: nada deve ser fixo em código — categorias, etapas e indicadores devem ser configuráveis para não travar a evolução para o Módulo 5.

---

## 10. Próximos Passos Sugeridos

1. Validar taxonomia inicial (Classe/Categoria/Tipo) com uma lista real de materiais.
2. Prototipar o fluxo de captura + OCR com etiquetas reais de 2–3 lojas diferentes para calibrar a extração.
3. Definir o MVP mínimo navegável: Captura → Base → 1 Projeto simples → Orçamento.
4. Modelar o banco de dados já prevendo as entidades do Módulo 5.
