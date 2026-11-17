# 🏛️ Benchmarking e Aprendizados da Obra ICENV 2024

Este documento registra a análise técnica e financeira da última obra realizada na **ICENV em 2024** (Banheiro de Acessibilidade, Janelas e Caixa d'Água), extraída dos arquivos de fechamento em `Obras_2024`. Esses dados servem de calibração orçamentária e operacional para as **Obras ICENV 2026** (com início oficial em **13/10/2026**).

---

## 1. Resumo Executivo da Obra de 2024

| Escopo / Frente | Custo Realizado | % do Total | Prestador / Fornecedores Chave |
| :--- | :---: | :---: | :--- |
| **Reforma Banheiro Acessibilidade** | R$ 18.578,48 | 65,4% | Wagner (MO), Telha Norte, JER Depósito, Leroy, Hiper Pedras |
| **Substituição de 4 Janelas das Salas** | R$ 8.246,76 | 29,0% | Serralheria (Vidros 150x120), Hiper Pedras, Leroy |
| **Conserto Vazamento e Caixa D'água** | R$ 1.600,00 | 5,6% | Wagner (MO) e JER Depósito |
| **TOTAL GERAL EXECUTADO & PAGO** | **R$ 28.425,24** | **100,0%** | - |

---

## 2. Divisão por Natureza de Custo (Mão de Obra vs Materiais)

* **Mão de Obra (MO):** R$ 11.600,00 (40,8%)
  * Wagner (Banheiro Acessibilidade): R$ 7.950,00
  * Wagner (Janelas das Salas): R$ 2.450,00
  * Wagner (Troca Caixa D'água): R$ 1.000,00
  * Wagner (Remoção de Entulho): R$ 200,00
* **Materiais e Suprimentos:** R$ 16.825,24 (59,2%)

---

## 3. Catálogo de Fornecedores Homologados em 2024

| Fornecedor | Especialidade / Itens Adquiridos | Volume Comprado (2024) | Relevância para a Obra 2026 |
| :--- | :--- | :---: | :--- |
| **JER Depósito de Mat. Construção** | Cimento, areia, brita, blocos, argamassa e miudezas brutas | R$ 3.479,25 | Depósito de bairro com agilidade de entrega para a fase de alvenaria e contrapiso. |
| **Telhanorte** | Pisos, azulejos, vaso com caixa acoplada, portas e barras de acessibilidade | R$ 5.808,48 | Grande home center para acabamentos e louças. |
| **Leroy Merlin** | Ralos sifonados, registros, chuveiros, plafons LED, torneiras elétricas e tintas | R$ 1.996,40 | Referência para elétrica, hidráulica fina e pintura. |
| **Hiper Pedras** | Soleiras e peitoris em granito polido (1,50 x 0,17m) | R$ 1.151,46 | **Parceiro prioritário** para cotar as divisórias de granito dos boxes do Banheiro Masculino 2026. |
| **Gesso Mandaqui** | Molduras e acabamentos de gesso | R$ 100,00 | Parceiro para o forro de gesso acartonado RU de 2026. |
| **ANDRA** | Quadro de distribuição, cabos flexíveis e disjuntores DIN | R$ 249,65 | Distribuidora especializada em materiais elétricos de alta qualidade. |
| **Serralheria Parceira** | Janelas de vidro temperado 150x120cm | R$ 3.680,00 | Especialista em esquadrias e vidros sob medida. |

---

## 4. Modalidade de Pagamento e Fluxo Financeiro (2024)

* **À Vista / Pix / Transferência:** **R$ 23.525,11** (82,7%)
* **Parcelado em Cartão (3 parcelas):** **R$ 5.432,93** (17,3%)
  * Parcela 01: R$ 3.087,53
  * Parcela 02: R$ 1.213,10
  * Parcela 03: R$ 1.132,30

> [!TIP]
> **Aplicação para 2026:** Para o orçamento de R$ 53.800,00, a tesouraria da ICENV pode planejar o desembolso da mão de obra semanalmente à vista (via medição de avanço) e parcelar lotes de acabamento (pisos, divisórias e louças) em 3x a 5x sem juros no cartão corporativo.

---

## 5. Diretrizes para o App de Gestão de Materiais e Obras

1. **Base Pré-cadastrada:** O aplicativo deve vir de fábrica com as 7 lojas acima cadastradas no módulo de Fornecedores.
2. **Cotação de Referência:** Os itens semelhantes do catálogo ([initialData.ts](../src/frontend/src/data/initialData.ts) e [seed_taxonomia.json](../data/seed_taxonomia.json)) devem comparar o valor orçado atual com o histórico de preços pago em 2024.
3. **Módulo de Mão de Obra:** Garantir o acompanhamento dos serviços da equipe de mão de obra através de boletins de medição atrelados às etapas do cronograma de 13/10/2026 a 15/11/2026.
