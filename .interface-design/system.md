# ObraCerta — Design System & Interface Guidelines (v3.3)

## 1. Direction & Intent
- **Domain:** Engenharia civil corporativa, gestão executiva de obras, orçamento analítico (WBS / EAP), gestão de serviços e empreitadas, suprimentos e conciliação de notas fiscais reais, controle de pranchas arquitetônicas (R00/R01) e acompanhamento de campo no canteiro.
- **Vibe / Feel:** Enterprise Engineering Workbench (híbrido Linear + precisão industrial Trimble/Leica Geosystems). Viewport fluido de 100%, alta densidade informativa, superfícies escuras em grafite/ardósia, acentos pontuais em âmbar de segurança/canteiro (`#f59e0b` / `#fbbf24`), e numerais tabulares de precisão (`tabular-nums`).
- **Focal Point:** Termômetro Físico-Financeiro com Semáforo de Contingência, Governança de Etapas por Sub-obra (`permissaoEdicaoEtapas`), Régua Dupla Medição × Desembolso em Serviços e Grade WBS.

## 2. Layout & Navegação Estratificada por Escopo
- **Full Viewport Shell:** Ocupação de 100% da largura e altura da janela (`h-screen w-screen overflow-hidden`).
- **Sidebar Fixa Estratificada em 3 Zonas (268px):**
  - Mesmo fundo grafite do canvas (`#060911`) separado por borda hairline `border-r border-white/[0.06]`, sem caixas aninhadas pesadas.
  - **Zona 01 · Cliente (`01 · CLIENTE`):** Cartão seletor de Cliente ativo (`#0a0f1c`) + 3 visões de nível cliente (`Visão do Portfólio`, `Clientes & Projetos`, `Notas Fiscais`).
  - **Divisor Estrutural + Zona 02 · Sub-obras (`02 · SUB-OBRAS`):** Faixa separadora `bg-[#090d16]/90 border-y border-white/[0.06]` seguida por Cartão de Seleção Agrupada (`#0a0f1c`) com filtro de `Projeto Agrupador` (`Todos os Projetos`, agrupadores do cliente, `Sub-obras Avulsas`), `<select>` com `<optgroup>` das sub-obras filtradas e linha de micro-telemetria (`OBRA-XX · Status | % físico`). Abaixo, trilho vertical indentado (`border-l-2 border-amber-400/30`) exibindo todos os 8 módulos exclusivos da sub-obra ativa (`Resumo Executivo`, `Orçamento (WBS)`, `Gestão de Serviços`, `Compras da Fase`, `Etapas & Cronograma`, `Canteiro & RDO`, `Plantas & Revisões`, `Dados & Controles`).
  - **Zona 03 · Base Técnica Global (Acordeão Recolhível):** Recolhido por padrão (`Catálogo de Insumos`, `Fornecedores`, `Taxonomia SINAPI`), abrindo automaticamente quando uma aba global está ativa.
  - Estado ativo silencioso estilo Linear: superfície translúcida `bg-white/[0.08] text-white font-semibold`, barra lateral esquerda âmbar de `2.5px` (`bg-amber-400`) e ícone em `text-amber-400`.
- **Top Context Header (54px):** Breadcrumb de escopo (`Cockpit Portfólio` | `Governança · Clientes, Projetos & Sub-obras` | `Cliente ▸ Projeto ▸ Seletor de Sub-obra ▸ Aba` | `Cadastros Comuns`), base de custos oficial (`SINAPI SP 2026`), status dinâmico da obra e controle global `Edição Ativa / Somente Leitura`.
- **Governança de Etapas & Gestão de Serviços:**
  - Cada Sub-obra controla `permissaoEdicaoEtapas` (`Edição de Etapas Liberada` vs. `Baseline Travada`), habilitando/bloqueando CRUD e reordenação de etapas em `ClientsScreen`, `PhysicalTrackingScreen`, `ExecutiveDashboardScreen` e `MobileCanteiroScreen`.
  - Editor multi-superfície de etapas físicas: `PhysicalTrackingScreen` oferece modos `Cartões` (edição inline por linha, presets + slider + `%` numérico exato, upload local/URL de fotos RDO + Lightbox) e `Grade em Massa` (`min-w-[1100px]`, ponderação física via `pesoPercentual` e totalizadores); `ExecutiveDashboardScreen` inclui toggle `Editar Etapas` com inclusão rápida e templates; `MobileCanteiroScreen` traz seletor multi-etapa (`#1..#N`), ajuste `-5%/+5%`, status rápidos e gaveta inline de edição.
  - `ServicesManagementScreen` aplica Régua Dupla (`% Físico Executado / Valor Medido` vs. `% Financeiro Pago`), alertando adiantamentos (`% Pago > % Executado + 12%`) e sincronizando com o teto de mão de obra da fase e o backend (`ServicoMaoObra` / `PagamentoMaoObra`).
- **Mobile Canteiro de Bolso (< 768px):**
  - Barra inferior (`Navigation.tsx`) com divisores entre Escopo Cliente, Sub-obra (incluindo `Serviços`) e Base Técnica.
  - Zero formulários pesados ou tabelas espremidas na aba *Canteiro* (`MobileCanteiroScreen.tsx`).
  - Cards macro: Termômetro Físico x Desembolso, Semáforo de Margem Técnica (10%), Frente Ativa com seletor touch de avanço em 1 toque (`0%`, `25%`, `50%`, `75%`, `100%`).
  - Feed fotográfico de Diário de Obra (RDO) com Lightbox ampliada em tela cheia.
  - Checklist touch-friendly de recebimento de materiais isolado por obra (`canteiro_checklist_${project.id}`).

## 3. Depth Strategy & Surfaces
- **Depth Strategy:** Borders-only com sutis transparências e elevações whisper-quiet (`border-slate-800/80`, `rgba(255,255,255,0.06)`).
- **Backgrounds:**
  - Base Canvas: `#060911` (Deep Charcoal)
  - Sidebar: `#070a12`
  - Top Header: `#090d16`
  - Cards Executivos & KPIs: `#0b0f19` com borda `border-slate-800/80`
  - Sub-Cards & Linhas Internas: `#06080e` / `#0f172a`
  - Control Hover: `rgba(255, 255, 255, 0.05)`

## 4. Typography & Numbers
- **Font Stack:**
  - UI Sans: `'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`
  - Data / Monospace: `'JetBrains Mono', ui-monospace, monospace`
- **Tabular Numbers Obrigatório:** Todo valor financeiro (R$), percentual (`%`), código de barras EAN, quantidade e número de NF utiliza obrigatoriamente `font-mono tabular-nums`.

## 5. Regra 60/30/10 de Cores
- **60% Estrutura:** Tons neutros escuros de ardósia e grafite (`#060911`, `#070a12`, `#0b0f19`, `slate-400`, `slate-500`).
- **30% Superfícies & Apoio:** Painéis de elevação `#0b0f19`, bordas suaves `border-slate-800`, texto primário branco/gelo.
- **10% Acentos Comunicativos:**
  - **Âmbar (`#f59e0b` / `#fbbf24`):** Identidade de obra, ações primárias, seleções e faturas.
  - **Esmeralda (`#10b981`):** Saldo em conta, conformidade do teto e etapas concluídas.
  - **Rubi / Rose (`#f43f5e`):** Alertas de estouro orçamentário e status crítico.
