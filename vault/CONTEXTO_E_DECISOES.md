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

---

## 3. Marcos e Cronograma de Alinhamento
* **30/09/2026:** Análise e extração dos dados reais da obra anterior de 2024; homologação de 7 fornecedores parceiros históricos; atualização do modelo de dados para v1.1.
* **30/09/2026:** Migração formal para o repositório de produto `sistema_de_obras`.
* **10/10/2026:** Decisão arquitetural de migração da infraestrutura: saída da workstation local para o **Home Lab (Notebook Dell)**, preservando a VPS Oracle-SGM; alinhamento de operação mobile offline com Tailscale e requisito de HTTPS para upgrades do PWA.
* **13/10/2026:** Início oficial da obra piloto ICENV 2026 (Prazo: 5 semanas).
* **16/11/2026:** Consolidação do projeto **Banheiro Feminino (Opção 2)** (Elétrico R00 com PDF A3 1:25, Modelo 3D Blender + Bonsai reparado, Simulador Web 3D atualizado) e migração completa de `H:\Meu Drive\01. ICENV\Obras_2026` para `clientes/icenv_2026/`.