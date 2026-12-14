import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiService,
  mapApiDetalheToProjeto,
  mapApiProjetoToFrontend,
  mapTaxonomiaArvoreToClasses,
} from '../services/apiService';
import {
  ConciliacaoFaseResponse,
  Projeto,
  TaxonomiaArvoreItem,
  TaxonomiaClasse,
} from '../types';

export const obraQueryKeys = {
  clientes: () => ['clientes'] as const,
  projetosMacro: (clienteId?: string | null) =>
    ['projetos-macro', clienteId || 'all'] as const,
  projetos: (clienteId?: string | null) => ['projetos', clienteId || 'all'] as const,
  projeto: (projetoId?: string | null) => ['projeto', projetoId || ''] as const,
  repositorioNfs: (clienteId?: string | null) =>
    ['repositorio-nfs', clienteId || ''] as const,
  taxonomia: () => ['taxonomia'] as const,
  materiais: () => ['materiais'] as const,
  fornecedores: () => ['fornecedores'] as const,
  relatorioExecutivo: (
    clienteId?: string | null,
    projetoIds: string[] = [],
    visao: 'executiva' | 'analitica' = 'executiva'
  ) =>
    [
      'relatorio-executivo',
      clienteId || 'all',
      [...projetoIds].sort().join(','),
      visao,
    ] as const,
};

export function invalidatePhaseQueries(
  queryClient: QueryClient,
  projetoIds: Array<string | null | undefined>,
  clienteId?: string | null
) {
  const uniq = Array.from(new Set(projetoIds.filter((x): x is string => Boolean(x))));
  uniq.forEach((pid) => {
    void queryClient.invalidateQueries({ queryKey: obraQueryKeys.projeto(pid) });
  });
  void queryClient.invalidateQueries({ queryKey: ['projetos'] });
  if (clienteId) {
    void queryClient.invalidateQueries({ queryKey: obraQueryKeys.repositorioNfs(clienteId) });
  } else {
    void queryClient.invalidateQueries({ queryKey: ['repositorio-nfs'] });
  }
  void queryClient.invalidateQueries({ queryKey: ['relatorio-executivo'] });
}

export function useClientes() {
  return useQuery({
    queryKey: obraQueryKeys.clientes(),
    queryFn: () => apiService.getClientes(),
  });
}

export function useProjetosMacro(clienteId?: string | null) {
  return useQuery({
    queryKey: obraQueryKeys.projetosMacro(clienteId),
    queryFn: () => apiService.getProjetosMacro(clienteId || undefined),
  });
}

export function useProjetos(clienteId?: string | null) {
  return useQuery({
    queryKey: obraQueryKeys.projetos(clienteId),
    queryFn: async (): Promise<Projeto[]> => {
      const rawList = await apiService.getProjetos(clienteId || undefined);
      return (rawList || []).map(mapApiProjetoToFrontend);
    },
  });
}

export interface ProjetoDetalheBundle {
  projeto: Projeto;
  conciliacao: ConciliacaoFaseResponse;
}

export function useProjetoDetalhe(projetoId?: string | null, baseProjeto?: Projeto | null) {
  return useQuery({
    queryKey: obraQueryKeys.projeto(projetoId),
    enabled: Boolean(projetoId),
    queryFn: async (): Promise<ProjetoDetalheBundle> => {
      const pid = projetoId as string;
      const [detalhe, compras, servicos, conciliacao] = await Promise.all([
        apiService.getProjetoDetalhe(pid),
        apiService.getCompras(pid),
        apiService.getServicosProjeto(pid),
        apiService.getConciliacaoOrcamentoFase(pid),
      ]);
      return {
        projeto: mapApiDetalheToProjeto(baseProjeto || undefined, detalhe, compras, servicos),
        conciliacao,
      };
    },
  });
}

export function useRepositorioNfs(clienteId?: string | null) {
  return useQuery({
    queryKey: obraQueryKeys.repositorioNfs(clienteId),
    enabled: Boolean(clienteId),
    queryFn: () => apiService.getRepositorioNfsCliente(clienteId as string),
  });
}

export interface TaxonomiaBundle {
  arvore: TaxonomiaArvoreItem[];
  classes: TaxonomiaClasse[];
}

export function useTaxonomia() {
  return useQuery({
    queryKey: obraQueryKeys.taxonomia(),
    queryFn: async (): Promise<TaxonomiaBundle> => {
      const arvore = await apiService.getTaxonomiaArvore();
      return {
        arvore,
        classes: mapTaxonomiaArvoreToClasses(arvore),
      };
    },
  });
}

export function useMateriais() {
  return useQuery({
    queryKey: obraQueryKeys.materiais(),
    queryFn: () => apiService.getMateriais(),
  });
}

export function useFornecedores() {
  return useQuery({
    queryKey: obraQueryKeys.fornecedores(),
    queryFn: () => apiService.getFornecedores(),
  });
}

export function useRelatorioExecutivo(params: {
  clienteId?: string | null;
  projetoIds?: string[];
  visao?: 'executiva' | 'analitica';
  enabled?: boolean;
}) {
  const projetoIds = params.projetoIds || [];
  const visao = params.visao || 'executiva';
  return useQuery({
    queryKey: obraQueryKeys.relatorioExecutivo(params.clienteId, projetoIds, visao),
    enabled:
      (params.enabled ?? true) &&
      (Boolean(params.clienteId) || projetoIds.length > 0),
    queryFn: () =>
      apiService.getRelatorioExecutivo({
        clienteId: params.clienteId || undefined,
        projetoIds,
        visao,
      }),
  });
}

export function useTaxonomiaMutations() {
  const queryClient = useQueryClient();

  const createCategoria = useMutation({
    mutationFn: apiService.createTaxonomiaCategoria,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: obraQueryKeys.taxonomia() });
    },
  });

  const updateCategoria = useMutation({
    mutationFn: ({
      categoriaId,
      payload,
    }: {
      categoriaId: number;
      payload: Parameters<typeof apiService.updateTaxonomiaCategoria>[1];
    }) => apiService.updateTaxonomiaCategoria(categoriaId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: obraQueryKeys.taxonomia() });
      void queryClient.invalidateQueries({ queryKey: obraQueryKeys.materiais() });
    },
  });

  const deleteCategoria = useMutation({
    mutationFn: (categoriaId: number) => apiService.deleteTaxonomiaCategoria(categoriaId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: obraQueryKeys.taxonomia() });
    },
  });

  return { createCategoria, updateCategoria, deleteCategoria };
}

export function useWbsItemCompraMutations(clienteId?: string | null) {
  const queryClient = useQueryClient();

  const vincularWbs = useMutation({
    mutationFn: async ({
      itemCompraId,
      payload,
    }: {
      itemCompraId: string;
      projetoId?: string | null;
      payload: {
        item_projeto_id?: string | null;
        classe_id?: number | null;
        classe_classificacao?: string | null;
      };
    }) => {
      const res = await apiService.vincularItemCompraWbs(itemCompraId, payload);
      if (!res.ok) {
        throw new Error(res.errorDetail || 'Falha ao atualizar vínculo WBS');
      }
      return res;
    },
    onSuccess: (_data, vars) => {
      invalidatePhaseQueries(queryClient, [vars.projetoId], clienteId);
    },
  });

  const promoverWbs = useMutation({
    mutationFn: async ({
      itemCompraId,
      payload,
    }: {
      itemCompraId: string;
      projetoId?: string | null;
      payload: Parameters<typeof apiService.promoverItemCompraWbs>[1];
    }) => {
      const res = await apiService.promoverItemCompraWbs(itemCompraId, payload);
      if (!res.ok) {
        throw new Error(res.errorDetail || 'Falha ao promover aditivo WBS');
      }
      return res;
    },
    onSuccess: (_data, vars) => {
      invalidatePhaseQueries(queryClient, [vars.projetoId], clienteId);
    },
  });

  return { vincularWbs, promoverWbs };
}
