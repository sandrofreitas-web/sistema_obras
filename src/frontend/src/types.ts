/**
 * Types according to the "Prontuário do Produto — App de Materiais de Construção e Reformas"
 */

export type UnidadeMedida = 'm²' | 'cx' | 'un' | 'kg' | 'litro' | 'm' | 'saco' | 'rolo' | 'par' | 'lata' | 'peça';

export interface PrecoCaptura {
  id: string;
  materialId: string;
  preco: number;
  unidade: UnidadeMedida | string;
  precoPorEmbalagem?: number;
  coberturaPorEmbalagem?: number;
  loja: string;
  cidade?: string;
  data: string; // ISO format
  fotoEtiqueta?: string;
  confiancaOCR?: number;
  observacoes?: string;
}

export interface Material {
  id: string;
  nome: string;
  fabricante: string;
  modelo: string;
  codigoBarras?: string;
  classeId?: number;
  categoriaId?: number;
  classe: string;       // ex: Revestimento, Hidráulica
  subgrupo?: string;
  categoria: string;    // ex: Piso, Parede, Metais Sanitários
  tipo: string;         // ex: Porcelanato Polido, Argamassa ACIII
  unidade: UnidadeMedida | string;
  precoAtual: number;
  precoPorEmbalagem?: number;
  coberturaPorEmbalagem?: number; // m² por caixa ou m² por galão
  lojaAtual: string;
  fotoPrincipal?: string;
  fotos?: string[];
  especificacoes?: Record<string, string>;
  observacoes?: string;
  status: 'catalogo' | 'selecionado';
  historicoPrecos: PrecoCaptura[];
  criadoEm: string;
  atualizadoEm: string;
}

export interface ClasseMaterial {
  id: number;
  nome: string;
  slug: string;
  ordem: number;
  icone?: string | null;
  eh_diversos: boolean;
  ativo: boolean;
}

export interface TaxonomiaCategoriaApi {
  id: number;
  classe_id: number;
  classe: string;
  subgrupo?: string | null;
  tipo: string;
  unidade_padrao: string;
  fator_embalagem_padrao: number;
}

export interface TaxonomiaArvoreItem {
  id: number;
  nome: string;
  slug: string;
  ordem: number;
  icone?: string | null;
  eh_diversos: boolean;
  categorias: TaxonomiaCategoriaApi[];
}

export interface TaxonomiaTipo {
  id: string;
  categoriaId?: number;
  nome: string;
  unidadePadrao?: string;
  fatorEmbalagemPadrao?: number;
}

export interface TaxonomiaCategoria {
  id: string;
  categoriaId?: number;
  subgrupo?: string | null;
  nome: string;
  unidadePadrao?: string;
  fatorEmbalagemPadrao?: number;
  tipos: TaxonomiaTipo[];
}

export interface TaxonomiaClasse {
  id: string;
  classeId?: number;
  nome: string;
  slug?: string;
  ordem?: number;
  ehDiversos?: boolean;
  icone?: string;
  categorias: TaxonomiaCategoria[];
}

export interface Loja {
  id: string;
  nome: string;
  rede?: string;
  endereco?: string;
  cidade?: string;
  telefone?: string;
  tipoParceiro?: string;
  especialidade?: string;
  status?: string;
  historico2024?: number;
  cnpj?: string;
}

export interface ItemProjeto {
  id: string;
  ambienteId: string;
  cenarioId: string;
  materialId: string;
  materialNome: string;
  fabricante: string;
  classeId?: number;
  classe: string;
  categoria: string;
  tipo: string;
  unidade: UnidadeMedida | string;
  quantidadeBase: number; // área bruta ou quantidade
  perdaTecnicaPercent: number; // ex: 10%
  quantidadeComPerda: number;
  precoUnitario: number;
  precoTotal: number;
  lojaReferencia?: string;
  observacoes?: string;
  etapaId?: string;
  comprado?: boolean;
  compradoManual?: boolean;
  origemItem?: 'orcamento_base' | 'aditivo_compra' | 'substituicao';
  qtdCompradaLiquida?: number;
  valorRealizadoLiquido?: number;
  desvioValor?: number;
  desvioPct?: number;
  statusSuprimento?: 'pendente' | 'parcial' | 'comprado' | 'excedente' | 'devolvido' | 'substituido';
  comprasVinculadasCount?: number;
  statusItem?: 'ativo' | 'devolvido' | 'substituido';
  substituiItemId?: string;
  motivoDevolucao?: string;
}

export interface Cenario {
  id: string;
  projetoId: string;
  nome: string; // ex: "Econômico / Essencial", "Padrão / Custo-Benefício", "Premium / Alto Padrão"
  descricao?: string;
  corTag?: string; // hex ou tailwind color
  itens: ItemProjeto[];
}

export interface Ambiente {
  id: string;
  projetoId: string;
  nome: string; // ex: "Cozinha", "Banheiro Suíte", "Sala de Estar"
  areaPisoM2: number;
  areaParedesM2?: number;
  perimetroM?: number;
  observacoes?: string;
}

export interface NfAlocacaoFase {
  id?: string;
  compraId?: string;
  projetoId: string;
  projetoNome?: string;
  codigoObra?: string;
  ambienteId?: string;
  criterioSplit: 'unico' | 'percentual' | 'valor_manual' | 'por_item';
  percentualAlocado: number;
  valorAlocado: number;
  observacoes?: string;
}

export interface CompraReal {
  id: string;
  clienteId?: string;
  projetoId: string;
  itemProjetoId?: string;
  descricao: string;
  categoria: string;
  ambienteId?: string;
  fornecedorLoja: string;
  data: string; // ISO YYYY-MM-DD
  quantidade: number;
  unidade: string;
  valorUnitario: number;
  valorTotal: number;
  valorTotalNf?: number;
  valorAlocado?: number;
  percentualAlocado?: number;
  fatorRateio?: number;
  isSplit?: boolean;
  alocacoes?: NfAlocacaoFase[];
  tipoDocumento?: 'compra' | 'devolucao_credito';
  statusFiscal?: 'ativa' | 'devolvida_parcial' | 'devolvida_credito' | 'estornada';
  creditoUtilizado?: number;
  compraOrigemId?: string;
  arquivoRepositorioPath?: string;
  valorPlanejado?: number; // Para cálculo de desvio
  numeroNotaFiscal?: string;
  fotoComprovante?: string;
  formaPagamento: 'pix' | 'cartao_credito' | 'cartao_debito' | 'boleto' | 'transferencia' | 'dinheiro';
  condicaoPagamento?: 'a_vista' | 'parcelado';
  quantidadeParcelas?: number;
  status: 'pago' | 'agendado' | 'pendente';
  observacoes?: string;
  chaveAcesso?: string;
  valorFrete?: number;
  valorDesconto?: number;
  itensFaturados?: ItemNotaFiscalExtraido[];
}

export interface CreditoFornecedor {
  id: string;
  clienteId?: string;
  fornecedorId?: number;
  fornecedorNome: string;
  projetoOrigemId?: string;
  compraOrigemId?: string;
  compraDevolucaoId?: string;
  numeroNfOrigem?: string;
  valorTotal: number;
  valorUtilizado: number;
  saldoDisponivel: number;
  status: 'disponivel' | 'parcial' | 'utilizado' | 'cancelado';
  observacoes?: string;
  criadoEm?: string;
}

export interface ItemNotaFiscalExtraido {
  id?: string;
  descricao: string;
  quantidade: number;
  unidade: string;
  valorUnitario: number;
  valorTotal: number;
  qtdDevolvida?: number;
  qtdDisponivelDevolucao?: number;
  valorDevolvido?: number;
  statusItemCompra?: 'ativo' | 'devolvido_parcial' | 'devolvido';
  codigoProduto?: string;
  ncm?: string;
  categoriaSugerida?: string;
  itemProjetoIdSugerido?: string;
  itemProjetoNomeSugerido?: string;
  itemProjetoNomeVinculado?: string;
  itemProjetoClasse?: string;
  classeId?: number;
  classeClassificacao?: string;
  confiancaMatching?: number;
  projetoIdDestino?: string;
  criarAditivoWbs?: boolean;
}

export interface ConciliacaoClasseRow {
  classe: string;
  planejado: number;
  realizado: number;
  desvio: number;
  desvio_pct: number;
  status: 'pendente' | 'economia' | 'excedente';
}

export interface ConciliacaoCompraVinculada {
  item_compra_id: string;
  compra_id: string;
  numero_nf: string;
  data_compra: string;
  fornecedor_nome: string;
  descricao_nf: string;
  qtd_comprada: number;
  qtd_devolvida: number;
  qtd_liquida: number;
  preco_unitario_real: number;
  valor_liquido: number;
  status_item_compra: string;
}

export interface ConciliacaoItemWbs {
  id: string;
  ambiente_id: string;
  ambiente_nome: string;
  material_nome: string;
  fabricante?: string | null;
  classe: string;
  categoria: string;
  tipo: string;
  unidade: string;
  origem_item: string;
  status_item: string;
  qtd_orcada: number;
  preco_unitario_estimado: number;
  valor_orcado: number;
  qtd_comprada_liquida: number;
  preco_unitario_real_medio: number;
  valor_realizado_liquido: number;
  desvio_valor: number;
  desvio_pct: number;
  status_suprimento: 'pendente' | 'parcial' | 'comprado' | 'excedente' | 'devolvido' | 'substituido';
  comprado: boolean;
  comprado_manual: boolean;
  compras_vinculadas: ConciliacaoCompraVinculada[];
}

export interface ConciliacaoItemCompraPendente {
  item_compra_id: string;
  compra_id: string;
  numero_nf: string;
  data_compra: string;
  fornecedor_nome: string;
  descricao_nf: string;
  qtd_comprada: number;
  qtd_devolvida: number;
  qtd_liquida: number;
  preco_unitario_real: number;
  valor_liquido: number;
  classe_sugerida: string;
  sugestao_item_projeto_id?: string | null;
  sugestao_item_nome?: string | null;
  score_confianca: number;
}

export interface ConciliacaoFaseResponse {
  projeto: {
    id: string;
    codigo_obra?: string | null;
    nome: string;
    cenario_id?: string | null;
  };
  resumo: {
    teto_materiais_baseline: number;
    teto_mao_obra_baseline: number;
    teto_global_baseline: number;
    wbs_orcado_base: number;
    wbs_aditivos: number;
    wbs_total_ativo: number;
    realizado_itens_vinculados: number;
    realizado_itens_avulsos: number;
    ajustes_frete_desconto_rateio: number;
    frete_rateado_fase: number;
    desconto_rateado_fase: number;
    devolucoes_total: number;
    realizado_liquido_nf: number;
    saldo_vs_wbs: number;
    saldo_vs_teto: number;
    itens_wbs_total: number;
    itens_compra_total: number;
    itens_compra_vinculados: number;
    itens_compra_pendentes_count: number;
    cobertura_vinculo_valor_pct: number;
    cobertura_vinculo_itens_pct: number;
  };
  por_classe: ConciliacaoClasseRow[];
  itens_wbs: ConciliacaoItemWbs[];
  itens_compra_pendentes: ConciliacaoItemCompraPendente[];
}

export interface NotaFiscalExtraida {
  sucesso: boolean;
  metodoExtracao: 'xml_sefaz' | 'ia_multimodal' | 'fallback';
  tipoDocumentoSugerido?: 'materiais' | 'servicos';
  fornecedorNome: string;
  cnpj?: string;
  numeroNf?: string;
  serie?: string;
  chaveAcesso?: string;
  dataCompra: string; // YYYY-MM-DD
  valorTotal: number;
  valorFrete?: number;
  valorDesconto?: number;
  formaPagamentoSugerida: 'pix' | 'cartao_credito' | 'cartao_debito' | 'boleto' | 'transferencia' | 'dinheiro';
  itens: ItemNotaFiscalExtraido[];
  confiancaGeral: number;
  observacoes?: string;
  arquivoNome?: string;
  arquivoHashSha256?: string;
}

export interface FotoDiario {
  id: string;
  etapaId: string;
  ambienteId?: string;
  data: string;
  fotoUrl: string;
  legenda: string;
}

export interface EtapaObra {
  id: string;
  projetoId: string;
  nome: string;
  ordem: number;
  percentualAvanco: number; // 0 a 100
  dataInicioEstimada?: string;
  dataFimEstimada?: string;
  status: 'nao_iniciada' | 'em_andamento' | 'concluida' | 'pausada';
  responsavel?: string;
  orcamentoPrevisto?: number;
  pesoPercentual?: number;
  observacoes?: string;
  fotosDiario: FotoDiario[];
}

export type CategoriaServicoObra =
  | 'empreitada_global'
  | 'demolicao_civil'
  | 'hidraulica_eletrica'
  | 'revestimentos'
  | 'marmoraria'
  | 'gesso_drywall'
  | 'marcenaria_divisorias'
  | 'pintura'
  | 'cacamba_limpeza'
  | 'projeto_laudo'
  | 'aditivo_extra';

export type RegimeServicoObra = 'empreitada_fechada' | 'preco_unitario' | 'diaria' | 'aditivo';

export type StatusServicoObra =
  | 'cotacao'
  | 'contratado'
  | 'em_execucao'
  | 'medido'
  | 'concluido'
  | 'pausado'
  | 'cancelado';

export interface ServicoAlocacaoFase {
  id?: string;
  servicoId?: string;
  projetoId: string;
  projetoNome?: string;
  codigoObra?: string | null;
  ambienteId?: string | null;
  etapaId?: string | null;
  criterioSplit: 'unico' | 'percentual' | 'valor_manual';
  percentualAlocado: number;
  valorAlocado: number;
  observacoes?: string | null;
}

export interface ServicoObra {
  id: string;
  projetoId?: string | null;
  clienteId?: string;
  projetoMacroId?: string;
  etapaId?: string;
  ambienteId?: string;
  codigoServico?: string;
  titulo: string;
  escopoDetalhado: string;
  categoria: CategoriaServicoObra;
  regime: RegimeServicoObra;
  prestadorNome: string;
  prestadorContato?: string;
  cnpjPrestador?: string;
  unidade?: string;
  quantidade?: number;
  valorUnitario?: number;
  valorContratado: number;
  valorContratadoTotal?: number;
  valorAlocado?: number;
  percentualAlocado?: number | null;
  fatorRateio?: number;
  isSplit?: boolean;
  alocacoes?: ServicoAlocacaoFase[];
  valorPago?: number;
  valorProgramado?: number;
  saldoRestante?: number;
  valorMedido?: number;
  percentualExecutado: number; // 0 a 100
  dataInicio?: string;
  dataPrevisaoFim?: string;
  status: StatusServicoObra;
  origemDocumento?: 'orcamento' | 'nfse' | 'manual';
  numeroNfse?: string;
  chaveAcessoNfse?: string;
  arquivoRepositorioPath?: string;
  observacoes?: string;
  pagamentos?: PagamentoServico[];
  criadoEm?: string;
  atualizadoEm?: string;
}

export interface PagamentoServico {
  id: string;
  servicoId: string;
  projetoId?: string | null;
  clienteId?: string;
  prestadorNome: string;
  descricaoParcela: string;
  dataPagamento: string; // YYYY-MM-DD
  valor: number;
  valorIntegral?: number;
  fatorRateio?: number;
  formaPagamento: 'pix' | 'transferencia' | 'boleto' | 'cartao_credito' | 'cartao_debito' | 'dinheiro';
  status: 'pago' | 'programado' | 'pendente';
  numeroNfse?: string;
  observacoes?: string;
  criadoEm?: string;
}

export interface Cliente {
  id: string;
  nome: string;
  tipo: 'Institucional' | 'Residencial' | 'Comercial' | 'Pessoal';
  documento?: string;
  contatoNome?: string;
  telefone?: string;
  email?: string;
  cidade?: string;
  observacoes?: string;
  criadoEm: string;
}

export interface ProjetoMacro {
  id: string;
  clienteId: string;
  nome: string;
  descricao?: string;
  status: 'planejamento' | 'em_andamento' | 'concluido' | 'pausado';
  pastaDocumentos?: string;
  dataInicio?: string;
  dataPrevisao?: string;
  criadoEm: string;
}

export interface Projeto {
  id: string;
  clienteId?: string;
  projetoMacroId?: string;
  codigoObra?: string;
  nome: string;
  descricao: string;
  cliente?: string;
  tipoObra?: string;
  enderecoObra?: string;
  responsavelTecnico?: string;
  mestreObra?: string;
  regimeContratacao?: string;
  observacoesTecnicas?: string;
  pastaDocumentos?: string;
  orcamentoMaoObra?: number;
  orcamentoMateriais?: number;
  orcamentoTeto?: number;
  reservaTecnica?: number;
  areaTotalM2: number;
  dataInicio: string;
  dataPrevisao: string;
  status: 'planejamento' | 'em_andamento' | 'concluido' | 'pausado';
  contingenciaPercent: number; // ex: 10%
  permissaoEdicaoEtapas?: boolean;
  cenarioAtivoId: string;
  cenarios: Cenario[];
  ambientes: Ambiente[];
  etapas: EtapaObra[];
  servicos?: ServicoObra[];
  pagamentosServicos?: PagamentoServico[];
  compras: CompraReal[];
  totalComprasValor?: number;
  totalComprasCount?: number;
  totalServicosValor?: number;
  criadoEm: string;
  atualizadoEm: string;
}

export interface RelatorioExecutivoCabecalho {
  cliente_id?: string | null;
  cliente_nome: string;
  projeto_macro?: string | null;
  fases_selecionadas: Array<{
    id: string;
    codigo_obra?: string | null;
    nome: string;
    status: string;
  }>;
  gerado_em: string;
  visao: 'executiva' | 'analitica';
  status_relatorio: 'PARCIAL' | 'FECHAMENTO' | string;
  responsavel_tecnico: string;
  contingencia_percent_info: Array<{
    projeto_id: string;
    codigo_obra?: string | null;
    contingencia_percent: number;
  }>;
}

export interface RelatorioExecutivoSumario {
  materiais_orcado_teto: number;
  materiais_wbs_ativo: number;
  materiais_realizado_liquido: number;
  servicos_orcado_teto: number;
  servicos_contratado: number;
  servicos_pago: number;
  servicos_saldo_pagar: number;
  total_orcado_global: number;
  total_realizado_comprometido: number;
  saldo_global: number;
  desvio_pct: number;
  avanco_fisico_medio: number;
}

export interface RelatorioExecutivoOut {
  cabecalho: RelatorioExecutivoCabecalho;
  sumario_executivo: RelatorioExecutivoSumario;
  por_fase: Array<{
    projeto_id: string;
    codigo_obra?: string | null;
    nome: string;
    status: string;
    avanco_fisico: number;
    materiais_teto: number;
    materiais_wbs_ativo: number;
    materiais_realizado: number;
    servicos_teto: number;
    servicos_contratado: number;
    servicos_pago: number;
    servicos_saldo: number;
    total_orcado: number;
    total_realizado: number;
    saldo: number;
  }>;
  por_classe: Array<{
    classe_id?: number | null;
    classe: string;
    ordem: number;
    eh_diversos: boolean;
    planejado: number;
    realizado: number;
    desvio: number;
    desvio_pct: number;
    status: 'pendente' | 'economia' | 'excedente' | string;
  }>;
  notas_fiscais: Array<{
    compra_id: string;
    data_compra: string;
    fornecedor_nome: string;
    numero_nf: string;
    tipo_documento: string;
    status_fiscal: string;
    forma_pagamento: string;
    valor_total_nf: number;
    valor_alocado_escopo: number;
    fases_alocadas: string[];
    rateada: boolean;
  }>;
  servicos: Array<{
    servico_id: string;
    codigo_servico?: string | null;
    categoria: string;
    titulo: string;
    prestador_nome: string;
    fases_alocadas: string[];
    contratado_escopo: number;
    pago_escopo: number;
    saldo_escopo: number;
    percentual_executado: number;
    status: string;
  }>;
  pendencias_e_ressalvas: {
    itens_avulsos_sem_wbs: {
      count: number;
      valor_total: number;
      itens: Array<Record<string, any>>;
    };
    itens_rateados_proporcionais: {
      count: number;
      valor_total: number;
      nota: string;
    };
    creditos_loja_cliente: {
      escopo_cliente: boolean;
      saldo_total: number;
      creditos: Array<Record<string, any>>;
    };
    itens_wbs_pendentes: {
      count: number;
      valor_previsto_pendente: number;
    };
    parcelas_futuras_comprometidas: {
      parcelas_nf_pendentes: number;
      servicos_saldo_pagar: number;
      total: number;
    };
  };
  detalhamento_analitico?: {
    itens_wbs: Array<{
      projeto_id: string;
      codigo_obra: string;
      ambiente_nome: string;
      material_nome: string;
      classe: string;
      qtd_orcada: number;
      unidade: string;
      valor_orcado: number;
      valor_realizado_liquido: number;
      desvio_valor: number;
      status_suprimento: string;
    }>;
    itens_nf: Array<{
      projeto_id: string;
      codigo_obra: string;
      numero_nf: string;
      data_compra: string;
      fornecedor_nome: string;
      descricao_nf: string;
      qtd_liquida: number;
      valor_liquido: number;
      vinculo_wbs: string;
      classe: string;
    }>;
  } | null;
}

export interface OCRResult {
  fabricante: string;
  modelo: string;
  preco: number;
  unidade: string;
  precoPorEmbalagem?: number;
  coberturaPorEmbalagem?: number;
  codigoBarras?: string;
  loja?: string;
  classeSugerida?: string;
  categoriaSugerida?: string;
  tipoSugerido?: string;
  observacoes?: string;
  confianca?: number;
  isFallback?: boolean;
}

export interface VersaoPlanta {
  id: string;
  plantaId: string;
  revisao: string;
  dataEmissao: string;
  autorArquiteto?: string;
  aprovadorGestor?: string;
  status: 'Vigente' | 'Em Revisão' | 'Superada';
  arquivoPdfUrl?: string;
  notasAlteracao?: string;
  metadadosExtracao?: Record<string, any>;
}

export interface PlantaProjeto {
  id: string;
  projetoId: string;
  codigoPrancha: string;
  titulo: string;
  disciplina: string;
  arquivoUrl?: string;
  revisaoVigente: string;
  dataUltimaEmissao: string;
  versoes: VersaoPlanta[];
}

export interface ItemRequisicaoCampo {
  id: string;
  descricao_informal: string;
  qtd_solicitada: number;
  unidade_solicitada?: string;
  material_sugerido_id?: string;
  loja_sugerida_id?: number;
  loja_sugerida_nome?: string;
  status?: string;
}

export interface RequisicaoCampo {
  id: string;
  projeto_id?: string;
  remetente_nome: string;
  canal: string;
  texto_original: string;
  audio_url?: string;
  status: string;
  criado_em?: string;
  data_requisicao?: string;
  itens: ItemRequisicaoCampo[];
}

