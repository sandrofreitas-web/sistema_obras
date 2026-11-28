---
name: icenv-edificacao
description: Padronização, criação/edição guiada e auditoria de alinhamento técnico para todas as edificações da Igreja Cristã Evangélica Nova Vida (ICENV) — Casa Pastoral, Banheiros, Templo, Cozinha, Salão Social, Salas EBD e Área Externa. Use ao criar, revisar ou auditar plantas DWG/DXF/PDF, contratos geométricos .json, cotas, referências de esquadrias/MEP ou sincronismo BIM/3D na pasta clientes/icenv_2026.
type: prompt
version: 1.0.0
categories:
  - architecture
  - engineering
  - cad
  - quality-assurance
---

# Skill: Alinhamento e Padronização de Edificações ICENV

Padroniza geometria, cotas, nomenclaturas de referência e fluxo de sincronismo entre todas as edificações das dependências da **Igreja Cristã Evangélica Nova Vida (ICENV)** (`clientes/icenv_2026/01_Projetos_e_Especificacoes/`).

Atua em **duas frentes**:
1. **Criação e Edição Padronizada:** Garante que qualquer novo desenho, revisão (`R00`, `R01`, `R02`) ou arquivo `.json` nasça aderente ao padrão institucional.
2. **Auditoria de Alinhamento:** Verifica divergências de origem, eixos de amarração, cotas, layers, prefixos de referência e sincronismo antes de emitir pranchas para obra.

---

## 1. Mapa de Edificações e Siglas Oficiais

Todas as edificações ficam nas dependências da ICENV e adotam sigla única para quadros, arquivos e referências cruzadas:

| Edificação / Setor | Sigla | Pasta / Status | Origem Local `(0,0)` |
| :--- | :---: | :--- | :--- |
| **Casa Pastoral** | `CP` | `01_Casa_Pastoral/` (Ativa) | Canto interno SW da edificação (`13.46 × 9.61 m`; Suíte `1.20 × 3.00 m`) |
| **Banheiro Feminino** | `BF` | `02_Banheiro_Feminino_Igreja/` (Ativa) | Canto interno SW do Banheiro Feminino (**bloco compartilhado com `BM`**) |
| **Banheiro Masculino** | `BM` | `03_Banheiro_Masculino_Igreja/` (Ativa) | **Compartilha `(0,0)` do `BF`** (setor Norte após parede divisória `230 mm`) |
| **Templo / Nave** | `TMP` | Prevista | Canto interno SW do bloco |
| **Cozinha** | `COZ` | Prevista | Canto interno SW do bloco |
| **Salão Social** | `SS` | Prevista | Canto interno SW do bloco |
| **Salas EBD** | `EBD` | Prevista | Canto interno SW do bloco |
| **Área Externa** | `EXT` | Prevista | Canto interno SW ou marco de implantação definido no `.json` |

### Regras de Coordenadas e Amarração entre Blocos
- **Unidade CAD:** `1 unidade CAD = 1 mm`, eixo `Y` para cima.
- **Origem local por bloco:** Cada bloco independente tem seu próprio `(0,0)`. Blocos contíguos na mesma estrutura (como `BF + BM`) **compartilham a mesma origem `(0,0)`** e documentam os eixos de amarração:
  - No bloco `BF + BM`, a parede divisória de `230 mm` fica em `Y = 3.020..3.250 mm` (Leste) e `Y = 4.650..4.880 mm` (Oeste), com entradas lado a lado na parede Oeste e comprimento total Oeste de `7.041 mm` (`7.04 m`).
- Sempre que um bloco fizer divisa com outro, registrar no `.json` (`metadata.origin_note` e `metadata.tie_axes`) as coordenadas de amarração entre eles.

---

## 2. Fonte Única de Verdade (`.json`)

O arquivo `layout_<bloco>.json` (em milímetros, no padrão de `02_Banheiro_Feminino_Igreja/layout_opcao2.json`) é a **fonte única de verdade geométrica**:
- Campos mínimos obrigatórios: `metadata` (`project`, `unit: "mm"`, `origin_note`, `ceiling_height_mm`, `wall_thickness_mm`), `bounds_internal`, `walls_polygon_mm` e listas de elementos (cabines, bancadas, esquadrias, pontos MEP).
- **Ordem obrigatória de atualização:**
  1. Atualizar ou validar o `.json` em `mm`.
  2. Propagar para o DWG/DXF via `cadcraft` (fazendo backup prévio).
  3. Propagar para modelo 3D Blender / Simulador Web (quando aplicável).
  4. Atualizar memoriais e listas de materiais (`.md`) e gerar PDF final.

---

## 3. Padronização de Cotas, Escala e Plotagem

- **Desenho vs. Texto da Cota:** A geometria no CADCraft e no `.json` é sempre em **milímetros (`mm`)**, mas o **valor exibido nos textos de cota nas pranchas deve ser em metros com 2 casas decimais e ponto** (ex.: `3.84`, `7.04`, `1.20`).
- **Escala Padrão de Plotagem:** **`1:25`** em folha **`ISO A3`** (`CADCraft PDF`, `lineweights: true`).
- **Legibilidade em Papel Branco:**
  - Não usar amarelo puro (`Color 2`) ou ciano claro (`Color 4`) em textos ou linhas MEP sobre fundo branco.
  - Usar `Color 30` (laranja) para `ELE_ILUMINACAO` e `Color 142` (ciano escuro) para `ELE_TOMADAS`.
- **Qualidade visual das cotas:** Evitar cotas sobrepostas a textos, blocos de louças ou traçados MEP; manter linhas de cota na layer `0_COTAS`.

---

## 4. Padronização de Referências e Nomenclaturas

Aplicar os mesmos prefixos em todas as edificações da ICENV para evitar ambiguidades em obra e nos memoriais:

| Categoria | Padrão Obrigatório | Exemplos | Observação |
| :--- | :--- | :--- | :--- |
| **Quadros Elétricos** | `QDC-<SIGLA>` | `QDC-CP`, `QDC-BF`, `QDC-BM`, `QDC-TMP`, `QDC-COZ` | Indicar edificação pela sigla oficial |
| **Circuitos Elétricos** | `C1..Cn` | `C1` (Ilum.), `C2` (TUG), `C3` (TUE Chuveiro) | Unificar como `C1..Cn` (evitar `CB-*` em novos projetos/revisões) |
| **Portas** | `P1..Pn` | `P1` (`0.70 × 2.10`), `P2` (`0.80 × 2.10`) | Numerar sequencialmente por bloco |
| **Janelas** | `J1..Jn` | `J1` (`0.60 × 0.80`), `J2` (`2.00 × 1.00`) | Informar largura × altura e peitoril no quadro/memorial |
| **Registros Hidráulicos** | `RG` / `RP` | `RG-1` (Gaveta/Geral), `RP-1` (Pressão/Chuveiro) | Numerar sequencialmente (`RG-1`, `RG-2`, `RP-1`) |
| **Esgoto e Ventilação** | `CS`, `CI`, `CV`, `AF` | `CS-1`, `CI-1`, `CV-1`, `AF-1` | Seguir layers `HID_*` de `CADCRAFT_GUIA_OPERACIONAL.md` |

### Layers Institucionais Obrigatórias
- **Arquitetura:** `0_ALVENARIA_EXISTENTE`, `0_ALVENARIA_NOVA`, `0_ALVENARIA_A_DEMOLIR`, `0_PORTAS_JANELAS`, `0_LOUCAS_METAIS`, `0_MOBILIARIO_HUMANIZADO`, `0_PISO_PAGINACAO`, `0_VEGETACAO_DECOR`, `0_COTAS`, `0_TEXTOS`, `0_PRANCHA_SELO`.
- **MEP:** `HID_AF_TUBULACAO`, `HID_AF_REGISTROS`, `HID_ESG_PRIMARIO`, `HID_ESG_SECUNDARIO`, `HID_ESG_VENTILACAO`, `HID_TEXTOS_COTAS`, `ELE_QUADROS_DR_DPS`, `ELE_ILUMINACAO`, `ELE_TOMADAS`, `ELE_ELETRODUTO_TETO`, `ELE_ELETRODUTO_PAREDE`, `ELE_TEXTOS_CIRCUITOS`.

---

## 5. Fluxo de Trabalho: Criação, Edição e Auditoria

### Ao Criar ou Editar um Projeto
1. **Backup obrigatório:** Antes de modificar qualquer `.dwg` existente, copiar para `_Backups_DWG/<Projeto>_<AAAAMMDD_HHMMSS>/`. Nunca sobrescrever uma revisão homologada (`R00`, `R01`, `R02`) quando houver mudança geométrica — incrementar para a próxima revisão.
2. **Validar `.json` primeiro:** Conferir `unit: "mm"`, `origin_note` e polígono de paredes.
3. **Executar no `cadcraft`:** Abrir/criar em `mm`, usar as layers institucionais, inserir cotas com texto em metros (`3.84`) e plotar PDF em `ISO A3` escala `1:25`.
4. **Sincronizar:** Atualizar `.dxf`, `.png`, `.pdf`, modelo 3D (se houver) e memoriais `.md` na pasta da edificação.

### Checklist de Auditoria de Alinhamento (Antes de Emitir)
Verificar e reportar objetivamente **Aprovado / Divergência** para cada item:
- [ ] **Origem e Amarração:** `(0,0)` documentado no `.json` e batendo com o DWG (e eixos de amarração conferidos se for bloco contíguo, como `BF`/`BM`).
- [ ] **Cotas:** Geometria em `mm` (`1:1`), textos de cota exibidos em metros com 2 casas decimais e ponto (`3.84`), sem sobreposição.
- [ ] **Escala e Plotagem:** PDF configurado em `ISO A3`, escala `1:25`, cores legíveis em papel branco (`Color 30` / `Color 142`).
- [ ] **Referências:** Quadro `QDC-<SIGLA>`, circuitos `C1..Cn`, portas `P1..Pn`, janelas `J1..Jn`, registros `RG`/`RP` consistentes entre DWG, `.json` e memorial `.md`.
- [ ] **Layers e Backup:** Entidades nas layers institucionais ICENV e backup salvo em `_Backups_DWG/`.
