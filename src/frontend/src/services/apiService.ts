import {
  Cliente,
  CreditoFornecedor,
  EtapaObra,
  NfAlocacaoFase,
  PagamentoServico,
  PlantaProjeto,
  Projeto,
  ProjetoMacro,
  RequisicaoCampo,
  ServicoObra,
} from '../types';

const API_BASE = '/api/v2';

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

export interface RepositorioNfItem {
  id: string;
  material_id: string;
  item_projeto_id?: string | null;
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
  };
  totais_por_fase: Array<{
    projeto_id: string;
    codigo_obra?: string | null;
    nome: string;
    status: string;
    total_alocado: number;
  }>;
  notas_fiscais: RepositorioNfRegistro[];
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
    tamanho_bytes: number;
    extensao: string;
    sha256: string;
    duplicado_de?: string | null;
    status_ingestao: 'ingerido' | 'pendente' | 'duplicado';
    compra_id?: string | null;
    numero_nf?: string | null;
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
  };
}

export interface CockpitDistribuicao {
  clientes: CockpitClienteResumo[];
  obras_sem_vinculo: CockpitObraResumo[];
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

export const apiService = {
  /**
   * Verifica a conectividade com o backend FastAPI no HomeLab
   */
  async checkHealth(): Promise<{ status: string; service?: string } | null> {
    try {
      const res = await fetch(`${API_BASE}/health`, { method: 'GET' });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  /**
   * Busca requisições enviadas pelo WhatsApp/N8N gravadas no PostgreSQL
   */
  async getRequisicoesCampo(projetoId?: string): Promise<RequisicaoCampo[]> {
    try {
      const url = projetoId
        ? `${API_BASE}/ia/requisicoes?projeto_id=${encodeURIComponent(projetoId)}`
        : `${API_BASE}/ia/requisicoes`;
      const res = await fetch(url, { method: 'GET' });
      if (!res.ok) {
        // Fallback para rota sem prefixo /ia se necessário
        const fallbackUrl = projetoId
          ? `${API_BASE}/requisicoes?projeto_id=${encodeURIComponent(projetoId)}`
          : `${API_BASE}/requisicoes`;
        const resFallback = await fetch(fallbackUrl, { method: 'GET' });
        if (!resFallback.ok) return [];
        return await resFallback.json();
      }
      return await res.json();
    } catch (e) {
      console.warn('Falha ao buscar requisições do campo via API:', e);
      return [];
    }
  },

  /**
   * Atualiza o status de uma requisição de campo (ex: 'Aprovado', 'Pendente', 'Comprado')
   */
  async updateRequisicaoStatus(requisicaoId: string, status: string): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/ia/requisicoes/${requisicaoId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      return res.ok;
    } catch (e) {
      console.warn('Erro ao atualizar status da requisição:', e);
      return false;
    }
  },

  /**
   * Busca a lista de projetos sincronizados no backend
   */
  async getProjetos(): Promise<any[]> {
    try {
      const res = await fetch(`${API_BASE}/projetos`);
      if (!res.ok) return [];
      return await res.json();
    } catch {
      return [];
    }
  },

  /**
   * Busca detalhes completos do projeto (árvore WBS, cenários, etapas, compras)
   */
  async getProjetoDetalhe(projetoId: string): Promise<any | null> {
    try {
      const res = await fetch(`${API_BASE}/projetos/${projetoId}`);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  /**
   * Busca compras reais registradas no banco de dados
   */
  async getCompras(projetoId?: string): Promise<any[]> {
    try {
      const url = projetoId
        ? `${API_BASE}/financeiro/compras?projeto_id=${encodeURIComponent(projetoId)}`
        : `${API_BASE}/financeiro/compras`;
      const res = await fetch(url);
      if (!res.ok) return [];
      return await res.json();
    } catch {
      return [];
    }
  },

  async updateCompraPagamento(
    compraId: string,
    payload: {
      formaPagamento: string;
      condicaoPagamento: 'a_vista' | 'parcelado';
      quantidadeParcelas: number;
    }
  ): Promise<boolean> {
    try {
      const res = await fetch(
        `${API_BASE}/financeiro/compras/${encodeURIComponent(compraId)}/pagamento`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            forma_pagamento: payload.formaPagamento,
            condicao_pagamento: payload.condicaoPagamento,
            quantidade_parcelas: payload.quantidadeParcelas,
          }),
        }
      );
      return res.ok;
    } catch {
      return false;
    }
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
  ): Promise<{ status: string; alocacoes: any[] } | null> {
    try {
      const res = await fetch(
        `${API_BASE}/financeiro/compras/${encodeURIComponent(compraId)}/split`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            criterio_split: payload.criterioSplit,
            alocacoes: payload.alocacoes,
            itens_alocacoes: payload.itensAlocacoes || [],
          }),
        }
      );
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async getRepositorioNfsCliente(clienteId: string): Promise<RepositorioNfClienteResponse | null> {
    try {
      const res = await fetch(
        `${API_BASE}/financeiro/clientes/${encodeURIComponent(clienteId)}/repositorio-nfs`
      );
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async getMaoDeObraCliente(clienteId: string): Promise<{
    cliente_id: string;
    resumo: {
      total_contratado: number;
      total_pago: number;
      total_programado: number;
      saldo_restante: number;
    };
    contratos: Array<{
      id: string;
      projeto_id: string;
      codigo_obra?: string | null;
      projeto_nome?: string | null;
      prestador_nome: string;
      escopo_etapa: string;
      valor_contratado: number;
      valor_pago_acumulado: number;
      status: string;
    }>;
    pagamentos: Array<{
      id: string;
      projeto_id?: string | null;
      servico_mo_id?: string | null;
      prestador_nome: string;
      data_pagamento: string;
      valor_pago: number;
      forma_pagamento: string;
      status: string;
      observacoes?: string | null;
    }>;
  } | null> {
    try {
      const res = await fetch(
        `${API_BASE}/financeiro/clientes/${encodeURIComponent(clienteId)}/mao-de-obra`
      );
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async scanRepositorioNfsCliente(
    clienteId: string,
    pastaPath?: string
  ): Promise<RepositorioScanResponse | null> {
    try {
      const res = await fetch(
        `${API_BASE}/financeiro/clientes/${encodeURIComponent(clienteId)}/repositorio-nfs/scan`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pasta_path: pastaPath || null }),
        }
      );
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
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
  ): Promise<any | null> {
    try {
      const res = await fetch(
        `${API_BASE}/financeiro/compras/${encodeURIComponent(compraId)}/devolucao`,
        {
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
        }
      );
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async getCreditosCliente(clienteId: string): Promise<CreditoFornecedor[]> {
    try {
      const res = await fetch(
        `${API_BASE}/financeiro/clientes/${encodeURIComponent(clienteId)}/creditos`
      );
      if (!res.ok) return [];
      const data = await res.json();
      if (!Array.isArray(data)) return [];
      return data.map((c: any) => ({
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
    } catch {
      return [];
    }
  },

  async aplicarCreditoEmCompra(
    creditoId: string,
    compraDestinoId: string,
    valorAplicado?: number
  ): Promise<any | null> {
    try {
      const res = await fetch(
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
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async updateItemProjetoStatus(
    projetoId: string,
    itemId: string,
    payload: {
      statusItem: 'ativo' | 'devolvido' | 'substituido';
      motivoDevolucao?: string;
      substituiItemId?: string;
    }
  ): Promise<boolean> {
    try {
      const res = await fetch(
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
      return res.ok;
    } catch {
      return false;
    }
  },

  /**
   * Busca fornecedores cadastrados
   */
  async getFornecedores(): Promise<any[]> {
    try {
      const res = await fetch(`${API_BASE}/suprimentos/fornecedores`);
      if (!res.ok) return [];
      return await res.json();
    } catch {
      return [];
    }
  },

  /**
   * Busca catálogo de materiais cadastrados
   */
  async getMateriais(): Promise<any[]> {
    try {
      const res = await fetch(`${API_BASE}/suprimentos/materiais`);
      if (!res.ok) return [];
      return await res.json();
    } catch {
      return [];
    }
  },

  // ============================================================================
  // CLIENTES, PROJETOS MACRO, COCKPIT & OBRAS (v3.1)
  // ============================================================================

  async getClientes(): Promise<Cliente[]> {
    try {
      const res = await fetch(`${API_BASE}/clientes`);
      if (!res.ok) return [];
      const data = await res.json();
      if (!Array.isArray(data)) return [];
      return data.map((c: any) => ({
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
      }));
    } catch (e) {
      console.warn('Falha ao buscar clientes via API:', e);
      return [];
    }
  },

  async createCliente(cliente: Partial<Cliente>): Promise<{ status: string; cliente_id: string } | null> {
    try {
      const res = await fetch(`${API_BASE}/clientes`, {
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
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      console.warn('Erro ao criar cliente via API:', e);
      return null;
    }
  },

  async updateCliente(clienteId: string, cliente: Partial<Cliente>): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/clientes/${encodeURIComponent(clienteId)}`, {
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
      return res.ok;
    } catch (e) {
      console.warn('Erro ao atualizar cliente via API:', e);
      return false;
    }
  },

  async deleteCliente(clienteId: string): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/clientes/${encodeURIComponent(clienteId)}`, {
        method: 'DELETE',
      });
      return res.ok;
    } catch (e) {
      console.warn('Erro ao remover cliente via API:', e);
      return false;
    }
  },

  async getProjetosMacro(clienteId?: string): Promise<ProjetoMacro[]> {
    try {
      const url = clienteId
        ? `${API_BASE}/projetos-macro?cliente_id=${encodeURIComponent(clienteId)}`
        : `${API_BASE}/projetos-macro`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const data = await res.json();
      if (!Array.isArray(data)) return [];
      return data.map((m: any) => ({
        id: m.id,
        clienteId: m.cliente_id,
        nome: m.nome,
        descricao: m.descricao || undefined,
        status: mapMacroStatusFromApi(m.status),
        pastaDocumentos: m.pasta_documentos || undefined,
        dataInicio: m.data_inicio || undefined,
        dataPrevisao: m.data_previsao_fim || undefined,
        criadoEm: m.criado_em || new Date().toISOString(),
      }));
    } catch (e) {
      console.warn('Falha ao buscar projetos macro via API:', e);
      return [];
    }
  },

  async createProjetoMacro(
    macro: Partial<ProjetoMacro>
  ): Promise<{ status: string; projeto_macro_id: string } | null> {
    try {
      const res = await fetch(`${API_BASE}/projetos-macro`, {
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
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      console.warn('Erro ao criar projeto macro via API:', e);
      return null;
    }
  },

  async updateProjetoMacro(macroId: string, macro: Partial<ProjetoMacro>): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/projetos-macro/${encodeURIComponent(macroId)}`, {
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
      return res.ok;
    } catch (e) {
      console.warn('Erro ao atualizar projeto macro via API:', e);
      return false;
    }
  },

  async deleteProjetoMacro(macroId: string): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/projetos-macro/${encodeURIComponent(macroId)}`, {
        method: 'DELETE',
      });
      return res.ok;
    } catch (e) {
      console.warn('Erro ao excluir projeto macro via API:', e);
      return false;
    }
  },

  async syncEtapasProjeto(projetoId: string, etapas: EtapaObra[]): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/projetos/${encodeURIComponent(projetoId)}/etapas`, {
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
      return res.ok;
    } catch (e) {
      console.warn('Erro ao sincronizar etapas via API:', e);
      return false;
    }
  },

  async syncServicosProjeto(
    projetoId: string,
    clienteId: string | undefined,
    servicos: ServicoObra[],
    pagamentos: PagamentoServico[]
  ): Promise<boolean> {
    const mapSrvStatus = (st: ServicoObra['status']): string => {
      switch (st) {
        case 'concluido':
          return 'Concluído';
        case 'em_execucao':
        case 'medido':
          return 'Em Andamento';
        case 'pausado':
          return 'Pausado';
        case 'cancelado':
          return 'Cancelado';
        default:
          return 'A Iniciar';
      }
    };
    const mapPagForma = (f: PagamentoServico['formaPagamento']): string => {
      switch (f) {
        case 'pix':
          return 'Pix';
        case 'transferencia':
          return 'Transferência';
        case 'boleto':
          return 'Boleto';
        case 'cartao_credito':
          return 'Cartão Crédito';
        case 'cartao_debito':
          return 'Cartão Débito';
        default:
          return 'Dinheiro';
      }
    };
    const mapPagStatus = (st: PagamentoServico['status']): string => {
      if (st === 'pago') return 'Pago';
      if (st === 'programado') return 'Programado';
      return 'Pendente';
    };

    try {
      const res = await fetch(
        `${API_BASE}/projetos/${encodeURIComponent(projetoId)}/servicos-sync`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cliente_id: clienteId || null,
            servicos: servicos.map((s) => ({
              id: s.id,
              prestador_nome: s.prestadorNome,
              escopo_etapa: s.titulo || s.escopoDetalhado,
              valor_contratado: Number(s.valorContratado || 0),
              status: mapSrvStatus(s.status),
            })),
            pagamentos: pagamentos.map((p) => ({
              id: p.id,
              servico_mo_id: p.servicoId,
              prestador_nome: p.prestadorNome,
              data_pagamento: p.dataPagamento,
              valor_pago: Number(p.valor || 0),
              forma_pagamento: mapPagForma(p.formaPagamento),
              status: mapPagStatus(p.status),
              observacoes: p.observacoes || p.descricaoParcela,
            })),
          }),
        }
      );
      return res.ok;
    } catch (e) {
      console.warn('Erro ao sincronizar serviços via API:', e);
      return false;
    }
  },

  async getCockpitDistribuicao(): Promise<CockpitDistribuicao | null> {
    try {
      const res = await fetch(`${API_BASE}/cockpit/distribuicao`);
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      console.warn('Falha ao buscar distribuição do cockpit:', e);
      return null;
    }
  },

  async updateProjeto(projetoId: string, data: Partial<Projeto>): Promise<boolean> {
    try {
      const payload: Record<string, any> = {
        cliente_id: 'clienteId' in data ? (data.clienteId || null) : undefined,
        projeto_macro_id: 'projetoMacroId' in data ? (data.projetoMacroId || null) : undefined,
        codigo_obra: 'codigoObra' in data ? (data.codigoObra || null) : undefined,
        nome: data.nome,
        status: data.status ? mapStatusToApi(data.status) : undefined,
        tipo_obra: 'tipoObra' in data ? (data.tipoObra || null) : undefined,
        endereco_obra: 'enderecoObra' in data ? (data.enderecoObra || null) : undefined,
        responsavel_tecnico: 'responsavelTecnico' in data ? (data.responsavelTecnico || null) : undefined,
        mestre_obra: 'mestreObra' in data ? (data.mestreObra || null) : undefined,
        regime_contratacao: 'regimeContratacao' in data ? (data.regimeContratacao || null) : undefined,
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
        descricao: 'descricao' in data ? (data.descricao || null) : undefined,
        observacoes_tecnicas: 'observacoesTecnicas' in data ? (data.observacoesTecnicas || null) : undefined,
        permissao_edicao_etapas:
          'permissaoEdicaoEtapas' in data ? data.permissaoEdicaoEtapas !== false : undefined,
      };
      const res = await fetch(`${API_BASE}/projetos/${encodeURIComponent(projetoId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return res.ok;
    } catch (e) {
      console.warn('Erro ao atualizar projeto via API:', e);
      return false;
    }
  },

  async createProjeto(data: Partial<Projeto>): Promise<{ status: string; projeto_id: string } | null> {
    try {
      const payload: Record<string, any> = {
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
      };
      const res = await fetch(`${API_BASE}/projetos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      console.warn('Erro ao criar projeto via API:', e);
      return null;
    }
  },

  // ============================================================================
  // PLANTAS & REVISÕES (ISOLADAS POR PROJETO_ID)
  // ============================================================================

  async getPlantas(projetoId: string): Promise<PlantaProjeto[]> {
    try {
      const res = await fetch(`${API_BASE}/projetos/${encodeURIComponent(projetoId)}/plantas`);
      if (!res.ok) return [];
      const data = await res.json();
      if (!Array.isArray(data)) return [];
      return data.map((p: any) => ({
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
    } catch (e) {
      console.warn('Falha ao buscar plantas via API:', e);
      return [];
    }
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
  ): Promise<{ status: string; planta_id: string } | null> {
    try {
      const res = await fetch(`${API_BASE}/projetos/${encodeURIComponent(projetoId)}/plantas`, {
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
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      console.warn('Erro ao criar prancha via API:', e);
      return null;
    }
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
  ): Promise<{ status: string; versao_id: string; revisao: string } | null> {
    try {
      const res = await fetch(`${API_BASE}/plantas/${encodeURIComponent(plantaId)}/versoes`, {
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
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      console.warn('Erro ao adicionar revisão de planta via API:', e);
      return null;
    }
  },
};
