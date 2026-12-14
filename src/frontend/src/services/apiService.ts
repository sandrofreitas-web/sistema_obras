import {
  Ambiente,
  Cliente,
  ConciliacaoFaseResponse,
  CompraReal,
  CreditoFornecedor,
  EtapaObra,
  ItemProjeto,
  Loja,
  Material,
  NfAlocacaoFase,
  NotaFiscalExtraida,
  PagamentoServico,
  PlantaProjeto,
  Projeto,
  ProjetoMacro,
  RelatorioExecutivoOut,
  RequisicaoCampo,
  ServicoObra,
  TaxonomiaArvoreItem,
  TaxonomiaCategoriaApi,
  TaxonomiaClasse,
} from '../types';

const API_BASE = '/api/v2';

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail || `Erro HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail || `Erro HTTP ${status}`;
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let detail = `Erro HTTP ${res.status}`;
    const contentType = res.headers.get('content-type') || '';
    try {
      if (contentType.includes('application/json')) {
        const body = await res.json();
        if (body && typeof body.detail === 'string') {
          detail = body.detail;
        } else if (body && Array.isArray(body.detail)) {
          detail = body.detail
            .map((e: any) => e?.msg || JSON.stringify(e))
            .join('; ');
        } else if (body && typeof body.message === 'string') {
          detail = body.message;
        }
      } else {
        const txt = (await res.text()).trim();
        if (txt) detail = txt.slice(0, 300);
      }
    } catch {
      // keep fallback HTTP status detail
    }
    throw new ApiError(res.status, detail);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export async function apiDownloadBlob(
  url: string,
  fallbackFilename: string
): Promise<{ filename: string }> {
  const res = await fetch(url, { method: 'GET' });
  if (!res.ok) {
    let detail = `Erro HTTP ${res.status}`;
    try {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const body = await res.json();
        if (body?.detail) detail = String(body.detail);
      } else {
        const txt = (await res.text()).trim();
        if (txt) detail = txt.slice(0, 300);
      }
    } catch {
      // ignore parse failure
    }
    throw new ApiError(res.status, detail);
  }

  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') || '';
  const matchStar = disp.match(/filename\*=UTF-8''([^;]+)/i);
  const matchPlain = disp.match(/filename="?([^";]+)"?/i);
  const filename = decodeURIComponent(
    (matchStar?.[1] || matchPlain?.[1] || fallbackFilename).trim()
  );

  const objectUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
  return { filename };
}

export interface CockpitObraResumo {
  id: string;
  codigo_obra?: string | null;
  nome: string;
  status: string;
  tipo_obra?: string | null;
  orcamento_teto: number;
  orcamento_mao_obra: number;
  orcamento_materiais: number;
  total_compras_valor: number;
  total_servicos_valor?: number;
  total_servicos_pago?: number;
  percentual_concluido_medio: number;
}

export interface CockpitProjetoResumo {
  id: string;
  nome: string;
  status: string;
  obras: CockpitObraResumo[];
}

export interface CockpitClienteResumo {
  id: string;
  nome: string;
  tipo: string;
  cidade?: string | null;
  projetos: CockpitProjetoResumo[];
}

export interface CockpitDistribuicao {
  clientes: CockpitClienteResumo[];
  obras_sem_vinculo: CockpitObraResumo[];
}

export interface RepositorioNfItem {
  id: string;
  material_id: string;
  item_projeto_id?: string | null;
  item_projeto_nome?: string | null;
  item_projeto_classe?: string | null;
  classe_id?: number | null;
  classe_classificacao?: string | null;
  descricao: string;
  qtd_comprada: number;
  qtd_devolvida?: number;
  qtd_disponivel_devolucao?: number;
  preco_unitario_real: number;
  subtotal: number;
  valor_devolvido?: number;
  status_item_compra?: 'ativo' | 'devolvido_parcial' | 'devolvido';
  projeto_id?: string | null;
  alocacao_id?: string | null;
}

export interface RepositorioNfRegistro {
  id: string;
  cliente_id?: string | null;
  projeto_macro_id?: string | null;
  projeto_id?: string | null;
  fornecedor_id: number;
  fornecedor_nome: string;
  numero_nf?: string | null;
  chave_acesso?: string | null;
  arquivo_hash_sha256?: string | null;
  arquivo_repositorio_path?: string | null;
  tipo_documento: 'compra' | 'devolucao_credito';
  status_fiscal?: 'ativa' | 'devolvida_parcial' | 'devolvida_credito' | 'estornada';
  credito_utilizado?: number;
  compra_origem_id?: string | null;
  data_compra: string;
  valor_total: number;
  valor_total_nf: number;
  valor_desembolso_liquido?: number;
  is_split: boolean;
  alocacao_pendente: boolean;
  saldo_nao_alocado: number;
  forma_pagamento: string;
  condicao_pagamento: 'a_vista' | 'parcelado';
  quantidade_parcelas: number;
  foto_nf_url?: string | null;
  observacoes?: string | null;
  alocacoes: Array<{
    id: string;
    compra_id: string;
    projeto_id: string;
    projeto_nome: string;
    codigo_obra?: string | null;
    criterio_split: NfAlocacaoFase['criterioSplit'];
    percentual_alocado: number;
    valor_alocado: number;
    observacoes?: string | null;
  }>;
  itens: RepositorioNfItem[];
  parcelas: Array<{
    id: string;
    numero_parcela: number;
    data_vencimento: string;
    valor_parcela: number;
    status: string;
  }>;
}

export interface RepositorioNfClienteResponse {
  cliente: { id: string; nome: string; tipo: string };
  resumo: {
    total_nfs: number;
    valor_total_compras: number;
    valor_devolucoes: number;
    valor_liquido: number;
    nfs_rateadas: number;
    nfs_pendentes_alocacao: number;
    creditos_disponiveis_total?: number;
    total_nfse_servicos?: number;
    valor_total_servicos_nfse?: number;
    valor_total_geral_nfs?: number;
  };
  totais_por_fase: Array<{
    projeto_id: string;
    codigo_obra?: string | null;
    nome: string;
    status: string;
    total_alocado: number;
    total_servicos_nfse?: number;
    total_servicos_geral?: number;
  }>;
  notas_fiscais: RepositorioNfRegistro[];
  notas_servicos?: any[];
  creditos?: Array<{
    id: string;
    cliente_id: string;
    fornecedor_id: number;
    fornecedor_nome: string;
    compra_origem_id: string;
    compra_devolucao_id?: string | null;
    numero_nf_origem?: string | null;
    valor_total: number;
    valor_utilizado: number;
    saldo_disponivel: number;
    status: 'disponivel' | 'parcial' | 'utilizado' | 'cancelado';
    observacoes?: string | null;
  }>;
  creditos_disponiveis_total?: number;
  cronograma_desembolso: Array<{
    mes_chave: string;
    valor_total: number;
    quantidade_parcelas: number;
  }>;
}

export interface RepositorioScanResponse {
  cliente_id: string;
  pasta_verificada: string;
  pasta_acessivel: boolean;
  mensagem?: string;
  arquivos: Array<{
    nome_arquivo: string;
    caminho: string;
    caminho_relativo?: string;
    tipo_pasta?: 'materiais' | 'servicos' | 'raiz';
    tamanho_bytes: number;
    extensao: string;
    sha256: string;
    duplicado_de?: string | null;
    status_ingestao: 'ingerido' | 'pendente' | 'duplicado';
    compra_id?: string | null;
    servico_id?: string | null;
    numero_nf?: string | null;
    numero_nfse?: string | null;
    valor_total?: number | null;
  }>;
  duplicados_detectados: Array<{
    arquivo: string;
    duplicado_de: string;
    sha256: string;
  }>;
  resumo: {
    total_arquivos: number;
    ja_ingeridos: number;
    pendentes: number;
    duplicados: number;
    materiais_total?: number;
    materiais_ingeridos?: number;
    servicos_total?: number;
    servicos_ingeridos?: number;
  };
}

export interface ServicosClienteResponse {
  cliente: { id: string; nome: string; tipo: string };
  resumo: {
    total_servicos: number;
    servicos_rateados: number;
    total_contratado: number;
    total_medido: number;
    total_pago: number;
    total_programado: number;
    saldo_restante: number;
    por_origem: Record<'orcamento' | 'nfse' | 'manual', { count: number; valor: number }>;
  };
  totais_por_fase: Array<{
    projeto_id: string;
    codigo_obra?: string | null;
    nome: string;
    status: string;
    orcamento_mao_obra: number;
    contratado: number;
    pago: number;
    programado: number;
    medido: number;
  }>;
  por_prestador: Array<{
    prestador: string;
    cnpj?: string | null;
    contratado: number;
    pago: number;
    programado: number;
    saldo: number;
    contratos: any[];
  }>;
  servicos: any[];
  pagamentos: any[];
  cronograma_pagamentos: Array<{
    mes_chave: string;
    valor_pago: number;
    valor_programado: number;
    total: number;
  }>;
}

export interface OrcamentosScanResponse {
  cliente_id: string;
  pasta_verificada: string;
  pasta_acessivel: boolean;
  mensagem?: string;
  arquivos: Array<{
    nome_arquivo: string;
    caminho: string;
    tamanho_bytes: number;
    extensao: string;
    sha256: string;
    status_vinculo: 'vinculado' | 'pendente';
    servicos_vinculados: Array<{
      id: string;
      codigo_servico?: string | null;
      titulo: string;
      prestador_nome: string;
      valor_contratado: number;
    }>;
  }>;
  resumo: {
    total_arquivos: number;
    vinculados: number;
    pendentes: number;
  };
}

export const mapStatusFromApi = (status?: string | null): Projeto['status'] => {
  const s = (status || '').toLowerCase().trim();
  if (s.includes('execu') || s.includes('andamento')) return 'em_andamento';
  if (s.includes('conclu')) return 'concluido';
  if (s.includes('paus')) return 'pausado';
  return 'planejamento';
};

export const mapStatusToApi = (status?: Projeto['status']): string => {
  switch (status) {
    case 'em_andamento':
      return 'Em Execução';
    case 'concluido':
      return 'Concluído';
    case 'pausado':
      return 'Pausado';
    default:
      return 'Planejamento';
  }
};

const mapMacroStatusFromApi = (status?: string | null): ProjetoMacro['status'] => {
  const s = (status || '').toLowerCase().trim();
  if (s.includes('andamento') || s.includes('execu')) return 'em_andamento';
  if (s.includes('conclu')) return 'concluido';
  if (s.includes('paus')) return 'pausado';
  return 'planejamento';
};

const mapMacroStatusToApi = (status?: ProjetoMacro['status']): string => {
  switch (status) {
    case 'em_andamento':
      return 'Em Andamento';
    case 'concluido':
      return 'Concluído';
    case 'pausado':
      return 'Pausado';
    default:
      return 'Planejamento';
  }
};

export const mapApiServicoToFrontend = (s: any): ServicoObra => ({
  id: s.id,
  projetoId: s.projeto_id ?? null,
  clienteId: s.cliente_id ?? undefined,
  projetoMacroId: s.projeto_macro_id ?? undefined,
  etapaId: s.etapa_id ?? undefined,
  ambienteId: s.ambiente_id ?? undefined,
  codigoServico: s.codigo_servico ?? undefined,
  titulo: s.titulo || s.escopo_etapa || 'Serviço',
  escopoDetalhado: s.escopo_detalhado || s.escopo_etapa || s.titulo || '',
  categoria: (s.categoria || 'empreitada_global') as ServicoObra['categoria'],
  regime: (s.regime || 'empreitada_fechada') as ServicoObra['regime'],
  prestadorNome: s.prestador_nome || 'Prestador',
  prestadorContato: s.prestador_contato ?? undefined,
  cnpjPrestador: s.cnpj_prestador ?? undefined,
  unidade: s.unidade || 'vb',
  quantidade: Number(s.quantidade ?? 1),
  valorUnitario: Number(s.valor_unitario ?? s.valor_contratado ?? 0),
  valorContratado: Number(s.valor_contratado ?? 0),
  valorContratadoTotal: Number(s.valor_contratado_total ?? s.valor_contratado ?? 0),
  valorAlocado: Number(s.valor_alocado ?? s.valor_contratado ?? 0),
  percentualAlocado:
    s.percentual_alocado !== undefined && s.percentual_alocado !== null
      ? Number(s.percentual_alocado)
      : 100,
  fatorRateio: s.fator_rateio !== undefined ? Number(s.fator_rateio) : 1,
  isSplit: Boolean(s.is_split),
  alocacoes: Array.isArray(s.alocacoes)
    ? s.alocacoes.map((a: any) => ({
        id: a.id,
        servicoId: a.servico_id,
        projetoId: a.projeto_id,
        projetoNome: a.projeto_nome,
        codigoObra: a.codigo_obra,
        ambienteId: a.ambiente_id,
        etapaId: a.etapa_id,
        criterioSplit: a.criterio_split,
        percentualAlocado: Number(a.percentual_alocado ?? 100),
        valorAlocado: Number(a.valor_alocado ?? 0),
        observacoes: a.observacoes,
      }))
    : [],
  valorPago: Number(s.valor_pago ?? s.valor_pago_acumulado ?? 0),
  valorProgramado: Number(s.valor_programado ?? 0),
  saldoRestante: Number(s.saldo_restante ?? 0),
  valorMedido: Number(s.valor_medido ?? 0),
  percentualExecutado: Number(s.percentual_executado ?? 0),
  dataInicio: s.data_inicio ?? undefined,
  dataPrevisaoFim: s.data_previsao_fim ?? undefined,
  status: (s.status || 'contratado') as ServicoObra['status'],
  origemDocumento: (s.origem_documento || 'orcamento') as ServicoObra['origemDocumento'],
  numeroNfse: s.numero_nfse ?? undefined,
  chaveAcessoNfse: s.chave_acesso_nfse ?? undefined,
  arquivoRepositorioPath: s.arquivo_repositorio_path ?? undefined,
  observacoes: s.observacoes ?? undefined,
  pagamentos: Array.isArray(s.pagamentos)
    ? s.pagamentos.map((p: any) => mapApiPagamentoServicoToFrontend(p))
    : [],
});

export const mapApiPagamentoServicoToFrontend = (p: any): PagamentoServico => ({
  id: p.id,
  servicoId: p.servico_id || p.servico_mo_id || '',
  projetoId: p.projeto_id ?? null,
  clienteId: p.cliente_id ?? undefined,
  prestadorNome: p.prestador_nome || '',
  descricaoParcela: p.descricao_parcela || p.observacoes || 'Pagamento de Serviço',
  dataPagamento: p.data_pagamento,
  valor: Number(p.valor ?? p.valor_pago ?? 0),
  valorIntegral: p.valor_integral !== undefined ? Number(p.valor_integral) : undefined,
  fatorRateio: p.fator_rateio !== undefined ? Number(p.fator_rateio) : 1,
  formaPagamento: (p.forma_pagamento || 'pix') as PagamentoServico['formaPagamento'],
  status: (p.status || 'pago') as PagamentoServico['status'],
  numeroNfse: p.numero_nfse ?? undefined,
  observacoes: p.observacoes ?? undefined,
});

export const mapTaxonomiaArvoreToClasses = (
  arvore: TaxonomiaArvoreItem[]
): TaxonomiaClasse[] => {
  return [...(arvore || [])]
    .sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
    .map((cl) => {
      const grouped = new Map<string, TaxonomiaCategoriaApi[]>();
      for (const cat of cl.categorias || []) {
        const key = (cat.subgrupo || cat.tipo || 'Geral').trim();
        const arr = grouped.get(key) || [];
        arr.push(cat);
        grouped.set(key, arr);
      }
      const categorias = Array.from(grouped.entries()).map(([groupName, cats]) => ({
        id: String(cats[0].id),
        categoriaId: cats[0].id,
        subgrupo: cats[0].subgrupo || null,
        nome: groupName,
        unidadePadrao: cats[0].unidade_padrao,
        fatorEmbalagemPadrao: Number(cats[0].fator_embalagem_padrao || 1),
        tipos: cats.map((c) => ({
          id: String(c.id),
          categoriaId: c.id,
          nome: c.tipo,
          unidadePadrao: c.unidade_padrao,
          fatorEmbalagemPadrao: Number(c.fator_embalagem_padrao || 1),
        })),
      }));

      return {
        id: String(cl.id),
        classeId: cl.id,
        nome: cl.nome,
        slug: cl.slug,
        ordem: cl.ordem,
        ehDiversos: Boolean(cl.eh_diversos),
        icone: cl.icone || undefined,
        categorias,
      };
    });
};

export const mapApiMaterialToFrontend = (m: any): Material => ({
  id: m.id,
  nome: m.descricao || 'Material',
  fabricante: m.fabricante || '—',
  modelo: m.modelo_sku || m.descricao || 'Padrão',
  codigoBarras: m.modelo_sku || undefined,
  classeId: m.classe_id ?? undefined,
  categoriaId: m.categoria_id ?? undefined,
  classe: m.classe_nome || m.categoria_classe || 'Materiais Diversos',
  subgrupo: m.categoria_subgrupo || undefined,
  categoria: m.categoria_subgrupo || m.categoria_tipo || 'Geral',
  tipo: m.categoria_tipo || 'Padrão',
  unidade: (m.unidade_venda || 'un') as Material['unidade'],
  precoAtual: Number(m.ultimo_preco_vista ?? 0),
  precoPorEmbalagem:
    m.historico_precos?.[0]?.preco_por_embalagem !== undefined &&
    m.historico_precos?.[0]?.preco_por_embalagem !== null
      ? Number(m.historico_precos[0].preco_por_embalagem)
      : undefined,
  coberturaPorEmbalagem:
    m.historico_precos?.[0]?.cobertura_por_embalagem !== undefined &&
    m.historico_precos?.[0]?.cobertura_por_embalagem !== null
      ? Number(m.historico_precos[0].cobertura_por_embalagem)
      : Number(m.fator_embalagem || 1),
  lojaAtual: m.ultima_loja || 'Loja não informada',
  fotoPrincipal: m.foto_referencia_url || undefined,
  observacoes: m.historico_precos?.[0]?.observacoes || undefined,
  status: 'catalogo',
  historicoPrecos: Array.isArray(m.historico_precos)
    ? m.historico_precos.map((p: any) => ({
        id: p.id,
        materialId: m.id,
        preco: Number(p.preco || 0),
        unidade: m.unidade_venda || 'un',
        precoPorEmbalagem:
          p.preco_por_embalagem !== undefined && p.preco_por_embalagem !== null
            ? Number(p.preco_por_embalagem)
            : undefined,
        coberturaPorEmbalagem:
          p.cobertura_por_embalagem !== undefined && p.cobertura_por_embalagem !== null
            ? Number(p.cobertura_por_embalagem)
            : undefined,
        loja: p.loja || 'Loja',
        data: p.data || new Date().toISOString(),
        fotoEtiqueta: p.foto_url || undefined,
        observacoes: p.observacoes || undefined,
      }))
    : [],
  criadoEm: m.data_ultima_captura || new Date().toISOString(),
  atualizadoEm: m.data_ultima_captura || new Date().toISOString(),
});

export const mapApiFornecedorToFrontend = (f: any): Loja => ({
  id: String(f.id),
  nome: f.nome,
  tipoParceiro: f.tipo_parceiro || undefined,
  especialidade: f.especialidade || undefined,
  status: f.status || 'Homologado',
  historico2024: Number(f.historico_compras_2024 || 0),
  telefone: f.telefone_contato || undefined,
  endereco: f.endereco || undefined,
  cnpj: f.cnpj || undefined,
});

export const mapApiClienteToFrontend = (c: any): Cliente => ({
  id: c.id,
  nome: c.nome,
  tipo: (c.tipo as Cliente['tipo']) || 'Institucional',
  documento: c.documento || undefined,
  contatoNome: c.contato_nome || undefined,
  telefone: c.telefone || undefined,
  email: c.email || undefined,
  cidade: c.cidade || undefined,
  observacoes: c.observacoes || undefined,
  criadoEm: c.criado_em || new Date().toISOString(),
});

export const mapApiMacroToFrontend = (m: any): ProjetoMacro => ({
  id: m.id,
  clienteId: m.cliente_id,
  nome: m.nome,
  descricao: m.descricao || undefined,
  status: mapMacroStatusFromApi(m.status),
  pastaDocumentos: m.pasta_documentos || undefined,
  dataInicio: m.data_inicio || undefined,
  dataPrevisao: m.data_previsao_fim || undefined,
  criadoEm: m.criado_em || new Date().toISOString(),
});

const mapApiFormaPagamento = (raw?: string | null): CompraReal['formaPagamento'] => {
  const s = (raw || '').toLowerCase();
  if (s.includes('debito')) return 'cartao_debito';
  if (s.includes('credito')) return 'cartao_credito';
  if (s.includes('pix')) return 'pix';
  if (s.includes('boleto')) return 'boleto';
  if (s.includes('transfer')) return 'transferencia';
  return 'dinheiro';
};

export const mapApiCompraToFrontend = (ac: any, defaultProjId = ''): CompraReal => {
  const formaPag = mapApiFormaPagamento(ac.forma_pagamento);
  const qtdParc = Number(ac.quantidade_parcelas || 1);
  const condPag: CompraReal['condicaoPagamento'] =
    ac.condicao_pagamento === 'a_vista' || ac.condicao_pagamento === 'parcelado'
      ? ac.condicao_pagamento
      : qtdParc > 1 || formaPag === 'cartao_credito' || formaPag === 'boleto'
      ? 'parcelado'
      : 'a_vista';

  const mappedAlocacoes: NfAlocacaoFase[] = Array.isArray(ac.alocacoes)
    ? ac.alocacoes.map((a: any) => ({
        id: a.id,
        compraId: a.compra_id,
        projetoId: a.projeto_id,
        projetoNome: a.projeto_nome,
        codigoObra: a.codigo_obra,
        criterioSplit: a.criterio_split,
        percentualAlocado: Number(a.percentual_alocado ?? 100),
        valorAlocado: Number(a.valor_alocado ?? 0),
        observacoes: a.observacoes,
      }))
    : [];

  const mappedItens = Array.isArray(ac.itens)
    ? ac.itens.map((it: any) => ({
        id: it.id,
        descricao: it.descricao || 'Item',
        quantidade: Number(it.qtd_comprada || 0),
        unidade: it.unidade || 'un',
        valorUnitario: Number(it.preco_unitario_real || 0),
        valorTotal: Number(it.subtotal || 0),
        qtdDevolvida: Number(it.qtd_devolvida || 0),
        qtdDisponivelDevolucao:
          it.qtd_disponivel_devolucao !== undefined
            ? Number(it.qtd_disponivel_devolucao)
            : Math.max(0, Number(it.qtd_comprada || 0) - Number(it.qtd_devolvida || 0)),
        valorDevolvido: Number(it.valor_devolvido || 0),
        statusItemCompra: it.status_item_compra || 'ativo',
        itemProjetoIdSugerido: it.item_projeto_id || undefined,
        itemProjetoNomeVinculado: it.item_projeto_nome || undefined,
        itemProjetoClasse: it.item_projeto_classe || undefined,
        classeId: it.classe_id ?? undefined,
        classeClassificacao: it.classe_classificacao || undefined,
        projetoIdDestino: it.projeto_id || undefined,
      }))
    : undefined;

  return {
    id: ac.id,
    clienteId: ac.cliente_id || undefined,
    projetoId: ac.projeto_id || defaultProjId,
    descricao: `NF ${ac.numero_nf || 'S/N'} • ${ac.fornecedor_nome || 'Fornecedor'}`,
    categoria: 'Materiais',
    fornecedorLoja: ac.fornecedor_nome || 'Fornecedor',
    data: ac.data_compra,
    quantidade: 1,
    unidade: 'un',
    valorUnitario: Number(ac.valor_total || 0),
    valorTotal: Number(ac.valor_total || 0),
    valorTotalNf: Number(ac.valor_total_nf ?? ac.valor_total ?? 0),
    valorAlocado: Number(ac.valor_alocado ?? ac.valor_total ?? 0),
    percentualAlocado:
      ac.percentual_alocado !== undefined && ac.percentual_alocado !== null
        ? Number(ac.percentual_alocado)
        : 100,
    fatorRateio: ac.fator_rateio !== undefined ? Number(ac.fator_rateio) : 1,
    isSplit: Boolean(ac.is_split),
    alocacoes: mappedAlocacoes,
    tipoDocumento: ac.tipo_documento || 'compra',
    statusFiscal: ac.status_fiscal || 'ativa',
    creditoUtilizado: Number(ac.credito_utilizado || 0),
    compraOrigemId: ac.compra_origem_id || undefined,
    arquivoRepositorioPath: ac.arquivo_repositorio_path || undefined,
    valorFrete: Number(ac.valor_frete || 0),
    valorDesconto: Number(ac.valor_desconto_geral || 0),
    itensFaturados: mappedItens,
    valorPlanejado: Number(ac.valor_total || 0),
    numeroNotaFiscal: ac.numero_nf || undefined,
    formaPagamento: formaPag,
    condicaoPagamento: condPag,
    quantidadeParcelas: condPag === 'a_vista' ? 1 : qtdParc,
    status: 'pago',
    observacoes: ac.observacoes || '',
  };
};

const mapEtapaApiList = (rawEtapas: any[], projId: string): EtapaObra[] => {
  return Array.isArray(rawEtapas)
    ? rawEtapas.map((et: any, idx: number) => ({
        id: et.id,
        projetoId: projId,
        nome: et.nome,
        ordem: et.ordem || idx + 1,
        percentualAvanco: Number(et.percentual_avanco || 0),
        dataInicioEstimada: et.data_inicio || undefined,
        dataFimEstimada: et.data_fim || undefined,
        status: (et.status || 'nao_iniciada') as EtapaObra['status'],
        responsavel: et.responsavel || undefined,
        orcamentoPrevisto:
          et.orcamento_previsto !== undefined && et.orcamento_previsto !== null
            ? Number(et.orcamento_previsto)
            : undefined,
        pesoPercentual:
          et.peso_percentual !== undefined && et.peso_percentual !== null
            ? Number(et.peso_percentual)
            : undefined,
        observacoes: et.observacoes || undefined,
        fotosDiario: [],
      }))
    : [];
};

export const mapApiProjetoToFrontend = (ap: any): Projeto => {
  const cenarioStdId = ap.cenario_ativo_id || `cenario-${ap.id}-std`;
  return {
    id: ap.id,
    clienteId: ap.cliente_id ?? undefined,
    projetoMacroId: ap.projeto_macro_id ?? undefined,
    codigoObra: ap.codigo_obra ?? undefined,
    nome: ap.nome,
    descricao: ap.descricao || '',
    tipoObra: ap.tipo_obra ?? undefined,
    enderecoObra: ap.endereco_obra ?? undefined,
    responsavelTecnico: ap.responsavel_tecnico ?? undefined,
    mestreObra: ap.mestre_obra ?? undefined,
    regimeContratacao: ap.regime_contratacao ?? undefined,
    observacoesTecnicas: ap.observacoes_tecnicas ?? undefined,
    permissaoEdicaoEtapas:
      ap.permissao_edicao_etapas !== undefined ? Boolean(ap.permissao_edicao_etapas) : true,
    orcamentoMaoObra: Number(ap.orcamento_mao_obra || 0),
    orcamentoMateriais: Number(ap.orcamento_materiais || 0),
    orcamentoTeto: Number(ap.orcamento_teto || 0),
    reservaTecnica: Number(ap.reserva_tecnica || 0),
    areaTotalM2: Number(ap.area_total_m2 || 0),
    dataInicio: ap.data_inicio || '',
    dataPrevisao: ap.data_previsao_fim || '',
    status: mapStatusFromApi(ap.status),
    contingenciaPercent: Number(ap.contingencia_percent ?? 10),
    cenarioAtivoId: cenarioStdId,
    cenarios: [{ id: cenarioStdId, projetoId: ap.id, nome: 'Cenário Executivo Padrão', itens: [] }],
    ambientes: [],
    etapas: mapEtapaApiList(ap.etapas, ap.id),
    servicos: [],
    pagamentosServicos: [],
    compras: [],
    totalComprasValor:
      ap.total_compras_valor !== undefined ? Number(ap.total_compras_valor) : undefined,
    totalComprasCount:
      ap.total_compras_count !== undefined ? Number(ap.total_compras_count) : undefined,
    totalServicosValor:
      ap.total_servicos_valor !== undefined ? Number(ap.total_servicos_valor) : undefined,
    criadoEm: ap.criado_em || new Date().toISOString(),
    atualizadoEm: ap.atualizado_em || new Date().toISOString(),
  };
};

export const mapApiDetalheToProjeto = (
  base: Projeto | undefined,
  detalhe: any,
  comprasApi: any[],
  servicosApi: ServicoObra[]
): Projeto => {
  const projId = detalhe.id;
  const apiAmbientes: Ambiente[] = Array.isArray(detalhe.ambientes)
    ? detalhe.ambientes.map((a: any) => ({
        id: a.id,
        projetoId: projId,
        nome: a.nome,
        areaPisoM2: Number(a.area_piso || 0),
        areaParedesM2: Number(a.area_parede || 0),
        perimetroM: Number(a.perimetro || 0),
        observacoes: a.observacoes || undefined,
      }))
    : base?.ambientes || [];

  const apiCenarios = Array.isArray(detalhe.cenarios)
    ? detalhe.cenarios.map((c: any) => ({
        id: c.id,
        projetoId: projId,
        nome: c.nome,
        itens: Array.isArray(c.itens)
          ? c.itens.map(
              (it: any): ItemProjeto => ({
                id: it.id,
                ambienteId: it.ambiente_id,
                cenarioId: it.cenario_id || c.id,
                materialId: it.material_id,
                materialNome: it.material_nome || 'Material',
                fabricante: it.fabricante || '',
                classeId: it.classe_id ?? undefined,
                classe: it.classe || 'Materiais Diversos',
                categoria: it.categoria || it.tipo || it.classe || 'Geral',
                tipo: it.tipo || 'Padrão',
                unidade: it.unidade || 'un',
                quantidadeBase: Number(it.quantidade_liquida || 0),
                perdaTecnicaPercent: Number(it.margem_perda_pct || 0),
                quantidadeComPerda: Number(it.quantidade_bruta || 0),
                precoUnitario: Number(it.preco_unitario || 0),
                precoTotal: Number(it.preco_total || 0),
                lojaReferencia: it.loja_referencia || undefined,
                observacoes: it.observacoes || undefined,
                comprado: Boolean(it.comprado),
                compradoManual: Boolean(it.comprado_manual),
                origemItem: it.origem_item || 'orcamento_base',
                qtdCompradaLiquida: Number(it.qtd_comprada_liquida || 0),
                valorRealizadoLiquido: Number(it.valor_realizado_liquido || 0),
                desvioValor: Number(it.desvio_valor || 0),
                desvioPct: Number(it.desvio_pct || 0),
                statusSuprimento: it.status_suprimento || 'pendente',
                comprasVinculadasCount: Number(it.compras_vinculadas_count || 0),
                statusItem: it.status_item || 'ativo',
                substituiItemId: it.substitui_item_id || undefined,
                motivoDevolucao: it.motivo_devolucao || undefined,
              })
            )
          : [],
      }))
    : base?.cenarios || [];

  const activeCenarioApi = Array.isArray(detalhe.cenarios)
    ? detalhe.cenarios.find((c: any) => c.ativo) || detalhe.cenarios[0]
    : null;

  const compras = Array.isArray(comprasApi)
    ? comprasApi.map((ac) => mapApiCompraToFrontend(ac, projId))
    : base?.compras || [];

  const pagamentosServicos = (servicosApi || []).flatMap((s) => s.pagamentos || []);

  const etapas = Array.isArray(detalhe.etapas)
    ? mapEtapaApiList(detalhe.etapas, projId)
    : base?.etapas || [];

  return {
    id: projId,
    clienteId: 'cliente_id' in detalhe ? detalhe.cliente_id || undefined : base?.clienteId,
    projetoMacroId:
      'projeto_macro_id' in detalhe ? detalhe.projeto_macro_id || undefined : base?.projetoMacroId,
    codigoObra: detalhe.codigo_obra ?? base?.codigoObra,
    nome: detalhe.nome || base?.nome || 'Fase',
    descricao: detalhe.descricao ?? base?.descricao ?? '',
    tipoObra: detalhe.tipo_obra ?? base?.tipoObra,
    enderecoObra: detalhe.endereco_obra ?? base?.enderecoObra,
    responsavelTecnico: detalhe.responsavel_tecnico ?? base?.responsavelTecnico,
    mestreObra: detalhe.mestre_obra ?? base?.mestreObra,
    regimeContratacao: detalhe.regime_contratacao ?? base?.regimeContratacao,
    observacoesTecnicas: detalhe.observacoes_tecnicas ?? base?.observacoesTecnicas,
    permissaoEdicaoEtapas:
      detalhe.permissao_edicao_etapas !== undefined
        ? Boolean(detalhe.permissao_edicao_etapas)
        : base?.permissaoEdicaoEtapas ?? true,
    orcamentoMaoObra:
      detalhe.orcamento_mao_obra !== undefined
        ? Number(detalhe.orcamento_mao_obra)
        : base?.orcamentoMaoObra || 0,
    orcamentoMateriais:
      detalhe.orcamento_materiais !== undefined
        ? Number(detalhe.orcamento_materiais)
        : base?.orcamentoMateriais || 0,
    orcamentoTeto:
      detalhe.orcamento_teto !== undefined ? Number(detalhe.orcamento_teto) : base?.orcamentoTeto || 0,
    reservaTecnica:
      detalhe.reserva_tecnica !== undefined
        ? Number(detalhe.reserva_tecnica)
        : base?.reservaTecnica || 0,
    areaTotalM2:
      detalhe.area_total_m2 !== undefined ? Number(detalhe.area_total_m2) : base?.areaTotalM2 || 0,
    dataInicio: detalhe.data_inicio ?? base?.dataInicio ?? '',
    dataPrevisao: detalhe.data_previsao_fim ?? base?.dataPrevisao ?? '',
    status: detalhe.status ? mapStatusFromApi(detalhe.status) : base?.status || 'planejamento',
    contingenciaPercent:
      detalhe.contingencia_percent !== undefined
        ? Number(detalhe.contingencia_percent)
        : base?.contingenciaPercent ?? 10,
    cenarioAtivoId: activeCenarioApi?.id || apiCenarios[0]?.id || base?.cenarioAtivoId || '',
    cenarios: apiCenarios,
    ambientes: apiAmbientes,
    etapas,
    servicos: servicosApi,
    pagamentosServicos,
    compras,
    criadoEm: base?.criadoEm || new Date().toISOString(),
    atualizadoEm: new Date().toISOString(),
  };
};

export const apiService = {
  async checkHealth(): Promise<{ status: string; service?: string }> {
    return apiFetch<{ status: string; service?: string }>(`${API_BASE}/health`);
  },

  async getRequisicoesCampo(projetoId?: string): Promise<RequisicaoCampo[]> {
    const url = projetoId
      ? `${API_BASE}/ia/requisicoes?projeto_id=${encodeURIComponent(projetoId)}`
      : `${API_BASE}/ia/requisicoes`;
    return apiFetch<RequisicaoCampo[]>(url);
  },

  async updateRequisicaoStatus(requisicaoId: string, status: string): Promise<any> {
    return apiFetch(`${API_BASE}/ia/requisicoes/${encodeURIComponent(requisicaoId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
  },

  async getProjetos(clienteId?: string): Promise<any[]> {
    const url = clienteId
      ? `${API_BASE}/projetos?cliente_id=${encodeURIComponent(clienteId)}`
      : `${API_BASE}/projetos`;
    return apiFetch<any[]>(url);
  },

  async getProjetoDetalhe(projetoId: string): Promise<any> {
    return apiFetch<any>(`${API_BASE}/projetos/${encodeURIComponent(projetoId)}`);
  },

  async getCompras(projetoId?: string): Promise<any[]> {
    const url = projetoId
      ? `${API_BASE}/financeiro/compras?projeto_id=${encodeURIComponent(projetoId)}`
      : `${API_BASE}/financeiro/compras`;
    return apiFetch<any[]>(url);
  },

  async createCompraManual(payload: {
    cliente_id?: string | null;
    projeto_macro_id?: string | null;
    projeto_id: string;
    fornecedor_id?: number | null;
    fornecedor_nome?: string | null;
    numero_nf?: string | null;
    data_compra: string;
    valor_total: number;
    forma_pagamento: string;
    condicao_pagamento?: 'a_vista' | 'parcelado';
    quantidade_parcelas?: number;
    observacoes?: string | null;
    credito_id?: string | null;
    valor_credito_aplicar?: number | null;
    itens: Array<{
      material_id?: string | null;
      descricao_nf: string;
      qtd_comprada: number;
      preco_unitario_real: number;
      unidade?: string;
      item_projeto_id?: string | null;
      projeto_id?: string | null;
      classe_id?: number | null;
      classe_classificacao?: string | null;
    }>;
  }): Promise<any> {
    return apiFetch(`${API_BASE}/financeiro/compras`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async updateCompraPagamento(
    compraId: string,
    payload: {
      formaPagamento: string;
      condicaoPagamento: 'a_vista' | 'parcelado';
      quantidadeParcelas: number;
    }
  ): Promise<any> {
    return apiFetch(`${API_BASE}/financeiro/compras/${encodeURIComponent(compraId)}/pagamento`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        forma_pagamento: payload.formaPagamento,
        condicao_pagamento: payload.condicaoPagamento,
        quantidade_parcelas: payload.quantidadeParcelas,
      }),
    });
  },

  async splitCompraFases(
    compraId: string,
    payload: {
      criterioSplit: 'unico' | 'percentual' | 'valor_manual' | 'por_item';
      alocacoes: Array<{
        projeto_id: string;
        ambiente_id?: string | null;
        valor_alocado?: number;
        percentual_alocado?: number;
        observacoes?: string;
      }>;
      itensAlocacoes?: Array<{ item_compra_id: string; projeto_id: string }>;
    }
  ): Promise<{ status: string; alocacoes: any[] }> {
    return apiFetch(`${API_BASE}/financeiro/compras/${encodeURIComponent(compraId)}/split`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        criterio_split: payload.criterioSplit,
        alocacoes: payload.alocacoes,
        itens_alocacoes: payload.itensAlocacoes || [],
      }),
    });
  },

  async ingestNotaFiscal(formData: FormData): Promise<NotaFiscalExtraida> {
    const raw = await apiFetch<any>(`${API_BASE}/financeiro/compras/ingest-nf`, {
      method: 'POST',
      body: formData,
    });
    return {
      sucesso: Boolean(raw.sucesso ?? true),
      metodoExtracao: raw.metodo_extracao || 'ia_multimodal',
      tipoDocumentoSugerido: raw.tipo_documento_sugerido || 'materiais',
      fornecedorNome: raw.fornecedor_nome || 'Fornecedor não identificado',
      cnpj: raw.cnpj || undefined,
      numeroNf: raw.numero_nf || undefined,
      serie: raw.serie || undefined,
      chaveAcesso: raw.chave_acesso || undefined,
      dataCompra: raw.data_compra || new Date().toISOString().split('T')[0],
      valorTotal: Number(raw.valor_total || 0),
      valorFrete: Number(raw.valor_frete || 0),
      valorDesconto: Number(raw.valor_desconto || 0),
      formaPagamentoSugerida: raw.forma_pagamento_sugerida || 'cartao_credito',
      confiancaGeral: Number(raw.confianca_geral || 0.9),
      observacoes: raw.observacoes || undefined,
      arquivoNome: raw.arquivo_nome || undefined,
      arquivoHashSha256: raw.arquivo_hash_sha256 || undefined,
      itens: (raw.itens || []).map((it: any) => ({
        descricao: it.descricao || 'Item NF',
        quantidade: Number(it.quantidade || 1),
        unidade: it.unidade || 'un',
        valorUnitario: Number(it.valor_unitario || 0),
        valorTotal: Number(it.valor_total || 0),
        codigoProduto: it.codigo_produto || undefined,
        ncm: it.ncm || undefined,
        categoriaSugerida: it.categoria_sugerida || 'Materiais Diversos',
        itemProjetoIdSugerido: it.item_projeto_id_sugerido || undefined,
        itemProjetoNomeSugerido: it.item_projeto_nome_sugerido || undefined,
        confiancaMatching: Number(it.confianca_matching || 0),
        projetoIdDestino: it.projeto_id_destino || undefined,
        criarAditivoWbs: Boolean(it.criar_aditivo_wbs),
      })),
    };
  },

  async confirmarNotaFiscal(payload: Record<string, any>): Promise<any> {
    return apiFetch(`${API_BASE}/financeiro/compras/confirm-nf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async getRepositorioNfsCliente(clienteId: string): Promise<RepositorioNfClienteResponse> {
    return apiFetch<RepositorioNfClienteResponse>(
      `${API_BASE}/financeiro/clientes/${encodeURIComponent(clienteId)}/repositorio-nfs`
    );
  },

  async getMaoDeObraCliente(clienteId: string): Promise<any> {
    return apiFetch(
      `${API_BASE}/financeiro/clientes/${encodeURIComponent(clienteId)}/mao-de-obra`
    );
  },

  async scanRepositorioNfsCliente(
    clienteId: string,
    pastaPath?: string
  ): Promise<RepositorioScanResponse> {
    return apiFetch<RepositorioScanResponse>(
      `${API_BASE}/financeiro/clientes/${encodeURIComponent(clienteId)}/repositorio-nfs/scan`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pasta_path: pastaPath || null }),
      }
    );
  },

  async registrarDevolucaoCompra(
    compraId: string,
    payload: {
      valorDevolucao?: number;
      modalidade: 'credito_loja' | 'estorno';
      numeroDocDevolucao?: string;
      dataDevolucao?: string;
      motivo?: string;
      itemProjetoIds?: string[];
      itens?: Array<{
        itemCompraId: string;
        qtdDevolvida: number;
        valorDevolucaoOverride?: number;
        atualizarWbs?: boolean;
      }>;
    }
  ): Promise<any> {
    return apiFetch(`${API_BASE}/financeiro/compras/${encodeURIComponent(compraId)}/devolucao`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valor_devolucao: payload.valorDevolucao ?? null,
        modalidade: payload.modalidade,
        numero_doc_devolucao: payload.numeroDocDevolucao || null,
        data_devolucao: payload.dataDevolucao || null,
        motivo: payload.motivo || null,
        item_projeto_ids: payload.itemProjetoIds || [],
        itens: (payload.itens || []).map((it) => ({
          item_compra_id: it.itemCompraId,
          qtd_devolvida: it.qtdDevolvida,
          valor_devolucao_override: it.valorDevolucaoOverride ?? null,
          atualizar_wbs: it.atualizarWbs ?? true,
        })),
      }),
    });
  },

  async getCreditosCliente(clienteId: string): Promise<CreditoFornecedor[]> {
    const data = await apiFetch<any[]>(
      `${API_BASE}/financeiro/clientes/${encodeURIComponent(clienteId)}/creditos`
    );
    return (data || []).map((c: any) => ({
      id: c.id,
      clienteId: c.cliente_id,
      fornecedorId: c.fornecedor_id,
      fornecedorNome: c.fornecedor_nome,
      projetoOrigemId: c.projeto_origem_id,
      compraOrigemId: c.compra_origem_id,
      compraDevolucaoId: c.compra_devolucao_id,
      numeroNfOrigem: c.numero_nf_origem,
      valorTotal: Number(c.valor_total || 0),
      valorUtilizado: Number(c.valor_utilizado || 0),
      saldoDisponivel: Number(c.saldo_disponivel || 0),
      status: c.status,
      observacoes: c.observacoes,
      criadoEm: c.criado_em,
    }));
  },

  async aplicarCreditoEmCompra(
    creditoId: string,
    compraDestinoId: string,
    valorAplicado?: number
  ): Promise<any> {
    return apiFetch(
      `${API_BASE}/financeiro/creditos/${encodeURIComponent(creditoId)}/aplicar`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          compra_destino_id: compraDestinoId,
          valor_aplicado: valorAplicado ?? null,
        }),
      }
    );
  },

  async updateItemProjetoStatus(
    projetoId: string,
    itemId: string,
    payload: {
      statusItem: 'ativo' | 'devolvido' | 'substituido';
      motivoDevolucao?: string;
      substituiItemId?: string;
    }
  ): Promise<any> {
    return apiFetch(
      `${API_BASE}/projetos/${encodeURIComponent(projetoId)}/itens/${encodeURIComponent(itemId)}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status_item: payload.statusItem,
          motivo_devolucao: payload.motivoDevolucao || null,
          substitui_item_id: payload.substituiItemId || null,
        }),
      }
    );
  },

  // ============================================================================
  // TAXONOMIA CANÔNICA, CATÁLOGO, CAPTURA E FORNECEDORES
  // ============================================================================

  async getTaxonomiaArvore(): Promise<TaxonomiaArvoreItem[]> {
    return apiFetch<TaxonomiaArvoreItem[]>(`${API_BASE}/suprimentos/taxonomia/arvore`);
  },

  async createTaxonomiaCategoria(payload: {
    classe_id: number;
    subgrupo?: string | null;
    tipo: string;
    unidade_padrao?: string;
    fator_embalagem_padrao?: number;
  }): Promise<TaxonomiaCategoriaApi> {
    return apiFetch<TaxonomiaCategoriaApi>(`${API_BASE}/suprimentos/taxonomia/categorias`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async updateTaxonomiaCategoria(
    categoriaId: number,
    payload: {
      classe_id?: number;
      subgrupo?: string | null;
      tipo?: string;
      unidade_padrao?: string;
      fator_embalagem_padrao?: number;
    }
  ): Promise<TaxonomiaCategoriaApi> {
    return apiFetch<TaxonomiaCategoriaApi>(
      `${API_BASE}/suprimentos/taxonomia/categorias/${categoriaId}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
  },

  async deleteTaxonomiaCategoria(categoriaId: number): Promise<any> {
    return apiFetch(`${API_BASE}/suprimentos/taxonomia/categorias/${categoriaId}`, {
      method: 'DELETE',
    });
  },

  async getFornecedores(): Promise<Loja[]> {
    const data = await apiFetch<any[]>(`${API_BASE}/suprimentos/fornecedores`);
    return (data || []).map(mapApiFornecedorToFrontend);
  },

  async createFornecedor(payload: {
    nome: string;
    tipo_parceiro?: string;
    especialidade?: string;
    cnpj?: string;
    telefone_contato?: string;
    endereco?: string;
  }): Promise<Loja> {
    const data = await apiFetch<any>(`${API_BASE}/suprimentos/fornecedores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return mapApiFornecedorToFrontend(data);
  },

  async updateFornecedor(fornecedorId: number, payload: Record<string, any>): Promise<Loja> {
    const data = await apiFetch<any>(`${API_BASE}/suprimentos/fornecedores/${fornecedorId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return mapApiFornecedorToFrontend(data);
  },

  async getMateriais(): Promise<Material[]> {
    const data = await apiFetch<any[]>(`${API_BASE}/suprimentos/materiais`);
    return (data || []).map(mapApiMaterialToFrontend);
  },

  async createMaterial(payload: {
    descricao: string;
    fabricante?: string;
    modelo_sku?: string;
    categoria_id?: number | null;
    unidade_venda?: string;
    fator_embalagem?: number;
    foto_referencia_url?: string;
  }): Promise<any> {
    return apiFetch(`${API_BASE}/suprimentos/materiais`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async updateMaterial(materialId: string, payload: Record<string, any>): Promise<any> {
    return apiFetch(`${API_BASE}/suprimentos/materiais/${encodeURIComponent(materialId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async deleteMaterial(materialId: string): Promise<any> {
    return apiFetch(`${API_BASE}/suprimentos/materiais/${encodeURIComponent(materialId)}`, {
      method: 'DELETE',
    });
  },

  async salvarCapturaPreco(payload: {
    material_id?: string;
    fornecedor_id?: number;
    loja?: string;
    descricao: string;
    fabricante?: string;
    modelo_sku?: string;
    categoria_id?: number;
    unidade_venda?: string;
    fator_embalagem?: number;
    preco_vista: number;
    preco_prazo?: number;
    preco_por_embalagem?: number;
    cobertura_por_embalagem?: number;
    observacoes?: string;
    foto_etiqueta_url?: string;
  }): Promise<any> {
    return apiFetch(`${API_BASE}/suprimentos/captura/salvar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  // ============================================================================
  // CLIENTES, PROJETOS MACRO, COCKPIT & OBRAS
  // ============================================================================

  async getClientes(): Promise<Cliente[]> {
    const data = await apiFetch<any[]>(`${API_BASE}/clientes`);
    return (data || []).map(mapApiClienteToFrontend);
  },

  async createCliente(cliente: Partial<Cliente>): Promise<{ status: string; cliente_id: string }> {
    return apiFetch(`${API_BASE}/clientes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: cliente.id,
        nome: cliente.nome,
        tipo: cliente.tipo || 'Institucional',
        documento: cliente.documento ?? null,
        contato_nome: cliente.contatoNome ?? null,
        telefone: cliente.telefone ?? null,
        email: cliente.email ?? null,
        cidade: cliente.cidade ?? null,
        observacoes: cliente.observacoes ?? null,
      }),
    });
  },

  async updateCliente(clienteId: string, cliente: Partial<Cliente>): Promise<any> {
    return apiFetch(`${API_BASE}/clientes/${encodeURIComponent(clienteId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: cliente.nome,
        tipo: cliente.tipo,
        documento: cliente.documento ?? null,
        contato_nome: cliente.contatoNome ?? null,
        telefone: cliente.telefone ?? null,
        email: cliente.email ?? null,
        cidade: cliente.cidade ?? null,
        observacoes: cliente.observacoes ?? null,
      }),
    });
  },

  async deleteCliente(clienteId: string): Promise<any> {
    return apiFetch(`${API_BASE}/clientes/${encodeURIComponent(clienteId)}`, {
      method: 'DELETE',
    });
  },

  async getProjetosMacro(clienteId?: string): Promise<ProjetoMacro[]> {
    const url = clienteId
      ? `${API_BASE}/projetos-macro?cliente_id=${encodeURIComponent(clienteId)}`
      : `${API_BASE}/projetos-macro`;
    const data = await apiFetch<any[]>(url);
    return (data || []).map(mapApiMacroToFrontend);
  },

  async createProjetoMacro(
    macro: Partial<ProjetoMacro>
  ): Promise<{ status: string; projeto_macro_id: string }> {
    return apiFetch(`${API_BASE}/projetos-macro`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: macro.id,
        cliente_id: macro.clienteId,
        nome: macro.nome,
        descricao: macro.descricao ?? null,
        status: mapMacroStatusToApi(macro.status),
        pasta_documentos: macro.pastaDocumentos ?? null,
        data_inicio: macro.dataInicio || null,
        data_previsao_fim: macro.dataPrevisao || null,
      }),
    });
  },

  async updateProjetoMacro(macroId: string, macro: Partial<ProjetoMacro>): Promise<any> {
    return apiFetch(`${API_BASE}/projetos-macro/${encodeURIComponent(macroId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cliente_id: macro.clienteId,
        nome: macro.nome,
        descricao: macro.descricao ?? null,
        status: macro.status ? mapMacroStatusToApi(macro.status) : undefined,
        pasta_documentos: macro.pastaDocumentos ?? null,
        data_inicio: macro.dataInicio || null,
        data_previsao_fim: macro.dataPrevisao || null,
      }),
    });
  },

  async deleteProjetoMacro(macroId: string): Promise<any> {
    return apiFetch(`${API_BASE}/projetos-macro/${encodeURIComponent(macroId)}`, {
      method: 'DELETE',
    });
  },

  async syncEtapasProjeto(projetoId: string, etapas: EtapaObra[]): Promise<any> {
    return apiFetch(`${API_BASE}/projetos/${encodeURIComponent(projetoId)}/etapas`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        etapas: etapas.map((et, idx) => ({
          id: et.id,
          nome: et.nome,
          ordem: et.ordem || idx + 1,
          data_inicio: et.dataInicioEstimada || null,
          data_fim: et.dataFimEstimada || null,
          percentual_avanco: Math.round(et.percentualAvanco || 0),
          status: et.status || 'nao_iniciada',
          responsavel: et.responsavel || null,
          orcamento_previsto:
            et.orcamentoPrevisto !== undefined && et.orcamentoPrevisto !== null
              ? Number(et.orcamentoPrevisto)
              : null,
          peso_percentual:
            et.pesoPercentual !== undefined && et.pesoPercentual !== null
              ? Number(et.pesoPercentual)
              : null,
          observacoes: et.observacoes || null,
        })),
      }),
    });
  },

  async getCockpitDistribuicao(): Promise<CockpitDistribuicao> {
    return apiFetch<CockpitDistribuicao>(`${API_BASE}/cockpit/distribuicao`);
  },

  async updateProjeto(projetoId: string, data: Partial<Projeto>): Promise<any> {
    const payload: Record<string, any> = {
      cliente_id: 'clienteId' in data ? data.clienteId || null : undefined,
      projeto_macro_id: 'projetoMacroId' in data ? data.projetoMacroId || null : undefined,
      codigo_obra: 'codigoObra' in data ? data.codigoObra || null : undefined,
      nome: data.nome,
      status: data.status ? mapStatusToApi(data.status) : undefined,
      tipo_obra: 'tipoObra' in data ? data.tipoObra || null : undefined,
      endereco_obra: 'enderecoObra' in data ? data.enderecoObra || null : undefined,
      responsavel_tecnico: 'responsavelTecnico' in data ? data.responsavelTecnico || null : undefined,
      mestre_obra: 'mestreObra' in data ? data.mestreObra || null : undefined,
      regime_contratacao: 'regimeContratacao' in data ? data.regimeContratacao || null : undefined,
      area_total_m2: data.areaTotalM2 !== undefined ? Number(data.areaTotalM2) : undefined,
      contingencia_percent:
        data.contingenciaPercent !== undefined ? Number(data.contingenciaPercent) : undefined,
      data_inicio: data.dataInicio || undefined,
      data_previsao_fim: data.dataPrevisao || undefined,
      orcamento_teto: data.orcamentoTeto !== undefined ? Number(data.orcamentoTeto) : undefined,
      orcamento_mao_obra:
        data.orcamentoMaoObra !== undefined ? Number(data.orcamentoMaoObra) : undefined,
      orcamento_materiais:
        data.orcamentoMateriais !== undefined ? Number(data.orcamentoMateriais) : undefined,
      reserva_tecnica: data.reservaTecnica !== undefined ? Number(data.reservaTecnica) : undefined,
      descricao: 'descricao' in data ? data.descricao || null : undefined,
      observacoes_tecnicas:
        'observacoesTecnicas' in data ? data.observacoesTecnicas || null : undefined,
      permissao_edicao_etapas:
        'permissaoEdicaoEtapas' in data ? data.permissaoEdicaoEtapas !== false : undefined,
    };
    return apiFetch(`${API_BASE}/projetos/${encodeURIComponent(projetoId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async createProjeto(data: {
    id?: string;
    clienteId?: string;
    projetoMacroId?: string;
    codigoObra?: string;
    nome: string;
    status?: Projeto['status'];
    tipoObra?: string;
    enderecoObra?: string;
    responsavelTecnico?: string;
    mestreObra?: string;
    regimeContratacao?: string;
    areaTotalM2?: number;
    contingenciaPercent?: number;
    dataInicio?: string;
    dataPrevisao?: string;
    orcamentoTeto?: number;
    orcamentoMaoObra?: number;
    orcamentoMateriais?: number;
    reservaTecnica?: number;
    descricao?: string;
    observacoesTecnicas?: string;
    permissaoEdicaoEtapas?: boolean;
    ambientes?: Array<{ nome: string; area_m2: number; pe_direito_m?: number; observacoes?: string }>;
    etapas?: Array<{ ordem: number; nome: string; status?: string; percentual_avanco?: number }>;
  }): Promise<{ status: string; projeto_id: string; cenario_id: string }> {
    return apiFetch(`${API_BASE}/projetos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: data.id,
        cliente_id: data.clienteId || undefined,
        projeto_macro_id: data.projetoMacroId || undefined,
        codigo_obra: data.codigoObra || undefined,
        nome: data.nome,
        status: mapStatusToApi(data.status),
        tipo_obra: data.tipoObra || undefined,
        endereco_obra: data.enderecoObra || undefined,
        responsavel_tecnico: data.responsavelTecnico || undefined,
        mestre_obra: data.mestreObra || undefined,
        regime_contratacao: data.regimeContratacao || undefined,
        area_total_m2: Number(data.areaTotalM2 || 0),
        contingencia_percent: Number(data.contingenciaPercent ?? 10),
        data_inicio: data.dataInicio || undefined,
        data_previsao_fim: data.dataPrevisao || undefined,
        orcamento_teto: Number(data.orcamentoTeto || 0),
        orcamento_mao_obra: Number(data.orcamentoMaoObra || 0),
        orcamento_materiais: Number(data.orcamentoMateriais || 0),
        reserva_tecnica: Number(data.reservaTecnica || 0),
        descricao: data.descricao || undefined,
        observacoes_tecnicas: data.observacoesTecnicas || undefined,
        permissao_edicao_etapas: data.permissaoEdicaoEtapas !== false,
        ambientes: data.ambientes,
        etapas: data.etapas,
      }),
    });
  },

  // ============================================================================
  // PLANTAS & REVISÕES
  // ============================================================================

  async getPlantas(projetoId: string): Promise<PlantaProjeto[]> {
    const data = await apiFetch<any[]>(
      `${API_BASE}/projetos/${encodeURIComponent(projetoId)}/plantas`
    );
    return (data || []).map((p: any) => ({
      id: p.id,
      projetoId: p.projeto_id,
      codigoPrancha: p.codigo_prancha,
      titulo: p.titulo,
      disciplina: p.disciplina,
      arquivoUrl: p.arquivo_url || undefined,
      revisaoVigente: p.revisao_vigente || 'R00',
      dataUltimaEmissao: p.data_ultima_emissao || '',
      versoes: (p.versoes || []).map((v: any) => ({
        id: v.id,
        plantaId: p.id,
        revisao: v.revisao,
        dataEmissao: v.data_emissao || '',
        autorArquiteto: v.autor_arquiteto || undefined,
        aprovadorGestor: v.aprovador_gestor || undefined,
        status: v.status || 'Vigente',
        notasAlteracao: v.notas_alteracao || undefined,
        metadadosExtracao: v.metadados || undefined,
      })),
    }));
  },

  async createPlanta(
    projetoId: string,
    payload: {
      codigoPrancha: string;
      titulo: string;
      disciplina: string;
      arquivoUrl?: string;
      revisaoInicial?: string;
      notasAlteracao?: string;
    }
  ): Promise<{ status: string; planta_id: string }> {
    return apiFetch(`${API_BASE}/projetos/${encodeURIComponent(projetoId)}/plantas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        codigo_prancha: payload.codigoPrancha,
        titulo: payload.titulo,
        disciplina: payload.disciplina,
        arquivo_url: payload.arquivoUrl || null,
        revisao_inicial: payload.revisaoInicial || 'R00',
        notas_alteracao: payload.notasAlteracao || null,
      }),
    });
  },

  async addVersaoPlanta(
    plantaId: string,
    payload: {
      revisao: string;
      autorArquiteto?: string;
      aprovadorGestor?: string;
      arquivoPdfUrl?: string;
      notasAlteracao?: string;
      metadadosExtracao?: Record<string, any>;
    }
  ): Promise<{ status: string; versao_id: string; revisao: string }> {
    return apiFetch(`${API_BASE}/plantas/${encodeURIComponent(plantaId)}/versoes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        revisao: payload.revisao,
        autor_arquiteto: payload.autorArquiteto || 'Arquiteto Titular',
        aprovador_gestor: payload.aprovadorGestor || 'Sandro Gestor',
        arquivo_pdf_url: payload.arquivoPdfUrl || null,
        notas_alteracao: payload.notasAlteracao || null,
        metadados_extracao: payload.metadadosExtracao || null,
      }),
    });
  },

  // ============================================================================
  // GESTÃO DE SERVIÇOS, ORÇAMENTOS, NFS-E & RATEIO ENTRE FASES
  // ============================================================================

  async getServicosProjeto(projetoId: string): Promise<ServicoObra[]> {
    const data = await apiFetch<any[]>(
      `${API_BASE}/servicos?projeto_id=${encodeURIComponent(projetoId)}`
    );
    return Array.isArray(data) ? data.map(mapApiServicoToFrontend) : [];
  },

  async getServicosCliente(clienteId: string): Promise<{
    raw: ServicosClienteResponse;
    servicos: ServicoObra[];
    pagamentos: PagamentoServico[];
  }> {
    const raw = await apiFetch<ServicosClienteResponse>(
      `${API_BASE}/servicos/clientes/${encodeURIComponent(clienteId)}/servicos`
    );
    return {
      raw,
      servicos: (raw.servicos || []).map(mapApiServicoToFrontend),
      pagamentos: (raw.pagamentos || []).map(mapApiPagamentoServicoToFrontend),
    };
  },

  async createServico(payload: Record<string, any>): Promise<ServicoObra> {
    const data = await apiFetch<any>(`${API_BASE}/servicos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return mapApiServicoToFrontend(data.servico || data);
  },

  async updateServico(servicoId: string, payload: Record<string, any>): Promise<ServicoObra> {
    const data = await apiFetch<any>(`${API_BASE}/servicos/${encodeURIComponent(servicoId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return mapApiServicoToFrontend(data.servico || data);
  },

  async updateServicoProgresso(servicoId: string, percentualExecutado: number): Promise<ServicoObra> {
    const data = await apiFetch<any>(
      `${API_BASE}/servicos/${encodeURIComponent(servicoId)}/progresso`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ percentual_executado: percentualExecutado }),
      }
    );
    return mapApiServicoToFrontend(data.servico || data);
  },

  async deleteServico(servicoId: string): Promise<any> {
    return apiFetch(`${API_BASE}/servicos/${encodeURIComponent(servicoId)}`, {
      method: 'DELETE',
    });
  },

  async splitServicoFases(
    servicoId: string,
    payload: {
      criterioSplit: 'unico' | 'percentual' | 'valor_manual';
      alocacoes: Array<{
        projeto_id: string;
        valor_alocado?: number;
        percentual_alocado?: number;
        observacoes?: string;
      }>;
    }
  ): Promise<{ status: string; alocacoes: any[] }> {
    return apiFetch(`${API_BASE}/servicos/${encodeURIComponent(servicoId)}/split`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        criterio_split: payload.criterioSplit,
        alocacoes: payload.alocacoes,
      }),
    });
  },

  async createPagamentoServico(
    servicoId: string,
    payload: Record<string, any>
  ): Promise<PagamentoServico> {
    const data = await apiFetch<any>(
      `${API_BASE}/servicos/${encodeURIComponent(servicoId)}/pagamentos`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    return mapApiPagamentoServicoToFrontend(data.pagamento || data);
  },

  async updatePagamentoServico(
    pagamentoId: string,
    payload: Record<string, any>
  ): Promise<PagamentoServico> {
    const data = await apiFetch<any>(
      `${API_BASE}/servicos/pagamentos/${encodeURIComponent(pagamentoId)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    return mapApiPagamentoServicoToFrontend(data.pagamento || data);
  },

  async deletePagamentoServico(pagamentoId: string): Promise<any> {
    return apiFetch(`${API_BASE}/servicos/pagamentos/${encodeURIComponent(pagamentoId)}`, {
      method: 'DELETE',
    });
  },

  async confirmarNfseServico(payload: Record<string, any>): Promise<{
    ok: boolean;
    errorDetail?: string;
    servico?: ServicoObra;
  }> {
    try {
      const data = await apiFetch<any>(`${API_BASE}/servicos/confirm-nfse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return {
        ok: true,
        servico: data.servico ? mapApiServicoToFrontend(data.servico) : undefined,
      };
    } catch (err: any) {
      return { ok: false, errorDetail: err?.detail || err?.message || 'Erro ao salvar NFS-e' };
    }
  },

  async scanOrcamentosCliente(
    clienteId: string,
    pastaPath?: string
  ): Promise<OrcamentosScanResponse> {
    return apiFetch<OrcamentosScanResponse>(
      `${API_BASE}/servicos/clientes/${encodeURIComponent(clienteId)}/orcamentos/scan`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pasta_path: pastaPath || null }),
      }
    );
  },

  // ============================================================================
  // SINCRONIZAÇÃO ORÇAMENTO (WBS) x COMPRAS POR FASE
  // ============================================================================

  async createItemProjeto(
    projetoId: string,
    payload: {
      ambiente_id?: string | null;
      material_id?: string | null;
      cenario_id?: string | null;
      qtd_necessaria_liquida: number;
      margem_perda_pct?: number;
      qtd_embalagem_fechada?: number;
      preco_unitario_estimado: number;
      descricao_item?: string;
      fabricante_item?: string;
      classe_id?: number | null;
      classe_nome?: string;
      categoria_nome?: string;
      tipo_nome?: string;
      unidade?: string;
      loja_referencia?: string;
      origem_item?: string;
      comprado_manual?: boolean;
      observacoes?: string;
    }
  ): Promise<{ status: string; item_id: string }> {
    return apiFetch(`${API_BASE}/projetos/${encodeURIComponent(projetoId)}/itens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async updateItemProjeto(
    projetoId: string,
    itemId: string,
    payload: Record<string, any>
  ): Promise<any> {
    return apiFetch(
      `${API_BASE}/projetos/${encodeURIComponent(projetoId)}/itens/${encodeURIComponent(itemId)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
  },

  async deleteItemProjeto(projetoId: string, itemId: string): Promise<any> {
    return apiFetch(
      `${API_BASE}/projetos/${encodeURIComponent(projetoId)}/itens/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' }
    );
  },

  async getConciliacaoOrcamentoFase(projetoId: string): Promise<ConciliacaoFaseResponse> {
    return apiFetch<ConciliacaoFaseResponse>(
      `${API_BASE}/projetos/${encodeURIComponent(projetoId)}/conciliacao-orcamento`
    );
  },

  async autoVincularConciliacaoFase(
    projetoId: string,
    payload: { limiar_confianca?: number; promover_avulsos?: boolean; dry_run?: boolean }
  ): Promise<any> {
    return apiFetch(
      `${API_BASE}/projetos/${encodeURIComponent(projetoId)}/conciliacao-orcamento/auto-vincular`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
  },

  async sincronizarTetosFase(
    projetoId: string,
    payload: {
      modo: 'wbs_ativo' | 'realizado' | 'maior_entre_wbs_e_realizado';
      sincronizar_mao_obra?: boolean;
    }
  ): Promise<any> {
    return apiFetch(
      `${API_BASE}/projetos/${encodeURIComponent(projetoId)}/conciliacao-orcamento/sincronizar-tetos`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
  },

  async vincularItemCompraWbs(
    itemCompraId: string,
    payload: {
      item_projeto_id?: string | null;
      classe_id?: number | null;
      classe_classificacao?: string | null;
    }
  ): Promise<{ ok: boolean; errorDetail?: string; data?: any }> {
    try {
      const data = await apiFetch(
        `${API_BASE}/financeiro/itens-compra/${encodeURIComponent(itemCompraId)}/vincular-wbs`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      return { ok: true, data };
    } catch (err: any) {
      return { ok: false, errorDetail: err?.detail || err?.message || 'Erro ao vincular WBS' };
    }
  },

  async promoverItemCompraWbs(
    itemCompraId: string,
    payload: {
      ambiente_id?: string | null;
      classe_id?: number | null;
      classe_nome?: string;
      categoria_nome?: string;
      tipo_nome?: string;
      unidade?: string;
      descricao_item?: string;
      observacoes?: string;
    }
  ): Promise<{ ok: boolean; errorDetail?: string; data?: any }> {
    try {
      const data = await apiFetch(
        `${API_BASE}/financeiro/itens-compra/${encodeURIComponent(itemCompraId)}/promover-wbs`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      return { ok: true, data };
    } catch (err: any) {
      return { ok: false, errorDetail: err?.detail || err?.message || 'Erro ao promover WBS' };
    }
  },

  // ============================================================================
  // RELATÓRIO EXECUTIVO UNIFICADO (JSON + PDF)
  // ============================================================================

  async getRelatorioExecutivo(params: {
    clienteId?: string | null;
    projetoIds?: string[];
    visao?: 'executiva' | 'analitica';
  }): Promise<RelatorioExecutivoOut> {
    const qs = new URLSearchParams();
    if (params.clienteId) qs.set('cliente_id', params.clienteId);
    if (params.projetoIds && params.projetoIds.length > 0) {
      qs.set('projeto_ids', params.projetoIds.join(','));
    }
    qs.set('visao', params.visao || 'executiva');
    return apiFetch<RelatorioExecutivoOut>(`${API_BASE}/relatorios/executivo?${qs.toString()}`);
  },

  async downloadRelatorioExecutivoPdf(params: {
    clienteId?: string | null;
    projetoIds?: string[];
    visao?: 'executiva' | 'analitica';
  }): Promise<{ filename: string }> {
    const qs = new URLSearchParams();
    if (params.clienteId) qs.set('cliente_id', params.clienteId);
    if (params.projetoIds && params.projetoIds.length > 0) {
      qs.set('projeto_ids', params.projetoIds.join(','));
    }
    qs.set('visao', params.visao || 'executiva');
    const visaoTag = params.visao === 'analitica' ? 'analitico' : 'executivo';
    return apiDownloadBlob(
      `${API_BASE}/relatorios/executivo/pdf?${qs.toString()}`,
      `relatorio_${visaoTag}.pdf`
    );
  },
};
