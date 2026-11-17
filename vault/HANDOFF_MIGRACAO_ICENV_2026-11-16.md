# Handoff de Sessão & Migração — Cliente Piloto ICENV 2026

**Data:** 16/11/2026  
**Origem migrada:** `H:\Meu Drive\01. ICENV\Obras_2026` (removida após validação de cópia exata: `104` arquivos / `79.480.103 bytes`)  
**Novo caminho oficial:** `G:\Meu Drive\01 Projetos\sistema_de_obras\clientes\icenv_2026`  
**Objetivo:** Consolidar o workspace pessoal em `sistema_de_obras` mantendo a ICENV como cliente-piloto em `clientes/icenv_2026/` (ignorado no `.gitignore`).

---

## 1. Ambiente Técnico Validado (Blender + Bonsai + CADCraft)

- **Blender:** `5.3.0` (Python `3.13.13`), conectado via MCP `blender` (add-on `2.0`, protocolo `16`).
- **Reparo executado no Bonsai (`0.9.0-post1`):**
  - A extensão `bl_ext.blender_org.bonsai` estava habilitada mas não carregava (`loaded=False`) porque faltavam as pastas `.libs` (4 DLLs) na extração dos wheels para `C:\Users\salmeida\AppData\Roaming\Blender Foundation\Blender\5.3\extensions\.local\lib\python3.13\site-packages`.
  - Extraídas as DLLs de `shapely-2.2.0` (`geos`, `geos_c`, `msvcp140`) e `pandas-3.0.6` (`msvcp140`) diretamente dos `.whl` locais e reativada a extensão (`addon_utils.check == (True, True)`, `1310` operadores `bpy.ops.bim`, `ifcopenshell 0.9.0.post1` operacional).
- **CADCraft MCP (`cadcraft`):** Usado para inspeção/edição de `.dwg`, exportação `.dxf`/`.png` e plotagem vetorial de PDFs em escala fixa (`CADCraft PDF`, `ISO A3`, `1:25`).

---

## 2. Estado Atual do Projeto `02_Banheiro_Feminino_Igreja` (Opção 2)

A Fase 2 da igreja evoluiu de conversão simples para **Banheiro Feminino (Opção 2)** (`3,84 m × 3,71 m`, pé-direito `2,60 m`, `3` cabines sanitárias + `1` box de chuveiro, bancada `2,07 m` com `3` cubas, paleta selecionada `0. Luxury Elizabeth 84x84`).

### Decisões de Projeto Elétrico (`R00` vigente)
- **`QDC-BF`:** Reposicionado para a parede oeste atrás do banco (`h = 1,50 m`), com disjuntor geral `50 A-C 2P`, `IDR 63 A / 30 mA` e `3× DPS Classe II`.
- **Interruptor `S3 (a,b,c)`:** Reposicionado para a parede norte junto à entrada (`h = 1,10 m`).
- **Bancada e Espelho:** Removidas a fita LED do espelho e as antigas tomadas `T1/T2` da bancada; substituídas por **2 arandelas LED `12 W` (`A1, A2`)** acima do espelho (`h = 2,25 m`, em `x = 2432,4 mm` e `x = 3196,4 mm`, nos intervalos entre as 3 cubas, comando `(c)` de `S3`).
- **Tomada `T1 10 A` (`C2`):** Adicionada na parede oeste junto ao banco (`y = 3570,1 mm`, `h = 1,10 m`, `600 VA`, cabo `2,5 mm²`, disjuntor `10 A / B`).
- **`TUE Secador 1800 W (C4)`:** Reposicionado para a parede leste junto à bancada (`x = 3800, y = 2545,8 mm, h = 1,30 m`, fase `F2`).
- **`TUE Chuveiro 5500 W 220V (C3)`:** Ligação direta `IPX4` na `Cabine 4` (`h = 2,20 m`, cabo `6,0 mm²`, disjuntor `32 A / B 2P`).
- **Iluminação teto (`L1–L5`, `18 W`):** `L1` corredor, `L2/L3` circulação, `L4` centralizada em `WC 2`, `L5 IP65` no eixo WC3/box.
- **Carga total instalada:** `8.027 VA` (`36,5 A` em `220 V`).

### Artefatos Sincronizados e Pasta Reorganizada
Dentro de `clientes/icenv_2026/01_Projetos_e_Especificacoes/02_Banheiro_Feminino_Igreja/`:
- **Raiz:** `README.md`, `Simulador_Opcao2_3D.html` (com arandelas e camadas `BIM Hidráulico` / `BIM Elétrico` atualizadas), `layout_opcao2.json`, `paletas.json`.
- **`01_Pranchas_Executivas/`:** `Humanizada_R02`, `Hidraulico_R00` e `Eletrico_R00` completos em `.dwg`, `.dxf`, `.png` e **`.pdf` (`ISO A3`, `1:25`)** — sendo o `Eletrico_R00.pdf` já ajustado para impressão em papel branco (`ELE_ILUMINACAO` em `Color 30`, `ELE_TOMADAS` em `Color 142`, rótulos limpos e Quadro de Cargas na prancha).
- **`02_Memoriais_e_Listas/`:** Memoriais de cálculo e listas de compras (+10% perda técnica) hidráulicos e elétricos atualizados.
- **`03_Modelo_3D_BIM/`:** `Banheiro_Feminino_Opcao2_3D.blend` (arquitetura, divisórias, louças e redes MEP em 3D sincronizadas com o DWG).
- **`04_Orcamentos/`:** PDFs de orçamentos (`Igreja Cristã 0893`, `0893-1`, `Sandro Freitas 1062-26`).
- **`05_Materiais_e_Renders/`:** `Material/` (duplicados removidos), `renders/` e `prompts/` atualizados.
- **`99_Historico_AsBuilt/`:** base cadastral e estudos antigos.

---

## 3. Pontos de Atenção / Próximos Passos ao Retomar no Novo Workspace

1. **Workspace:** Abrir o próximo chat diretamente em `G:\Meu Drive\01 Projetos\sistema_de_obras` (e, após encerrar a sessão anterior em `H:\`, remover manualmente a pasta vazia `H:\Meu Drive\01. ICENV\Obras_2026` caso deseje).
2. **Frontend `initialData.ts`:** Os caminhos `pastaDocumentos` já foram atualizados para `G:\Meu Drive\01 Projetos\sistema_de_obras\clientes\icenv_2026`, mas `INITIAL_PROJECT_MASCULINO` ainda descreve o escopo antigo ("Banheiro Masculino") — atualizar quando for sincronizar os itens reais da Fase 2 no app.
3. **Melhorias opcionais identificadas no modelo 3D:**
   - Na simulação no Blender, `L4` sobre `WC 2` gera sombra nas cabines laterais (`WC 1` e `WC 3`) devido às divisórias de `2,10 m`; avaliar spots individuais caso o cliente queira mais luz interna nas cabines.
   - No `Eletrico_R00.dwg`, restam apenas 2 pequenos tracinhos antigos (`17C`, `17D` em `x=1850, 3750`) se quiser removê-los numa revisão `R01`.
