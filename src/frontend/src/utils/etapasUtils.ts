import { EtapaObra } from '../types';

export interface StageTemplateItem {
  nome: string;
  pesoPercentual: number;
  observacoes: string;
}

export type StageTemplateKey =
  | 'reforma_sanitaria'
  | 'obra_civil'
  | 'instalacoes_mep'
  | 'acabamento_rapido';

export const STAGE_TEMPLATES: Record<
  StageTemplateKey,
  { label: string; items: StageTemplateItem[] }
> = {
  reforma_sanitaria: {
    label: 'Reforma Sanitária',
    items: [
      {
        nome: '1. Demolições, Remoções & Caçamba',
        pesoPercentual: 15,
        observacoes: 'Desativação, quebra de revestimentos e descarte de entulho',
      },
      {
        nome: '2. Infraestrutura Hidráulica & Elétrica',
        pesoPercentual: 30,
        observacoes: 'Pontos de água fria, esgoto, registros, eletrodutos e enfiação',
      },
      {
        nome: '3. Contrapiso, Regularização & Impermeabilização',
        pesoPercentual: 25,
        observacoes: 'Caimento de piso, argamassa polimérica e teste estanqueidade 72h',
      },
      {
        nome: '4. Revestimentos, Forro, Louças & Entrega',
        pesoPercentual: 30,
        observacoes: 'Porcelanato, azulejo, forro RU, divisórias, bancadas e metais',
      },
    ],
  },
  obra_civil: {
    label: 'Obra Civil',
    items: [
      {
        nome: '1. Mobilização, Demolição & Limpeza',
        pesoPercentual: 10,
        observacoes: 'Isolamento da área e preparação de canteiro',
      },
      {
        nome: '2. Alvenaria, Estrutura & Laje',
        pesoPercentual: 25,
        observacoes: 'Levantamento de paredes, vergas, vigas e respaldos',
      },
      {
        nome: '3. Instalações MEP (Elétrica & Hidráulica)',
        pesoPercentual: 20,
        observacoes: 'Tubulações embutidas, quadros elétricos e testes de pressão',
      },
      {
        nome: '4. Revestimentos & Esquadrias',
        pesoPercentual: 25,
        observacoes: 'Emboço, pisos, azulejos, portas, janelas e soleiras',
      },
      {
        nome: '5. Pintura, Acabamentos & Comissionamento',
        pesoPercentual: 20,
        observacoes: 'Pintura final, limpeza técnica, checklist e entrega',
      },
    ],
  },
  instalacoes_mep: {
    label: 'Instalações MEP',
    items: [
      {
        nome: '1. Abertura de Rasgos & Infraestrutura Seca',
        pesoPercentual: 30,
        observacoes: 'Cortes em alvenaria, eletrodutos, caixas e prumadas',
      },
      {
        nome: '2. Cabeamento, Tubulação & Pressurização',
        pesoPercentual: 40,
        observacoes: 'Passagem de cabos, soldagem PVC e testes de estanqueidade',
      },
      {
        nome: '3. Acabamentos, Disjuntores & Metais',
        pesoPercentual: 30,
        observacoes: 'Tomadas, luminárias, disjuntores, registros e comissionamento',
      },
    ],
  },
  acabamento_rapido: {
    label: 'Acabamento Rápido',
    items: [
      {
        nome: '1. Preparação & Regularização de Superfícies',
        pesoPercentual: 25,
        observacoes: 'Lixamento, selador, massa corrida/acrílica e proteção',
      },
      {
        nome: '2. Revestimentos, Rodapés & Pintura',
        pesoPercentual: 50,
        observacoes: 'Assentamento cerâmico, rejunte e demãos finais de tinta',
      },
      {
        nome: '3. Instalações Finais, Limpeza & Vistoria',
        pesoPercentual: 25,
        observacoes: 'Metais, luminárias, limpeza pós-obra e termo de entrega',
      },
    ],
  },
};

/** Gera ID curto (<= 20 chars) compatível com PostgreSQL VARCHAR(36). */
export const createEtapaId = (): string => {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `et-${ts}-${rand}`;
};

export const deriveEtapaStatusFromProgress = (
  percentual: number,
  prevStatus?: EtapaObra['status']
): EtapaObra['status'] => {
  const pct = Math.min(100, Math.max(0, Math.round(percentual || 0)));
  if (pct >= 100) return 'concluida';
  if (prevStatus === 'pausada' && pct < 100) return 'pausada';
  if (pct > 0) return 'em_andamento';
  return 'nao_iniciada';
};

export const deriveProgressFromEtapaStatus = (
  status: EtapaObra['status'],
  currentPercent: number
): number => {
  const clamped = Math.min(100, Math.max(0, Math.round(currentPercent || 0)));
  switch (status) {
    case 'concluida':
      return 100;
    case 'nao_iniciada':
      return 0;
    case 'em_andamento':
      return clamped > 0 && clamped < 100 ? clamped : clamped >= 100 ? 75 : 25;
    case 'pausada':
      return clamped >= 100 ? 75 : clamped;
    default:
      return clamped;
  }
};

export const calcAvancoFisicoObra = (
  etapas?: EtapaObra[]
): { percentual: number; isPonderado: boolean; somaPesos: number } => {
  if (!etapas || etapas.length === 0) {
    return { percentual: 0, isPonderado: false, somaPesos: 0 };
  }
  const somaPesos = etapas.reduce((acc, e) => acc + Math.max(0, Number(e.pesoPercentual || 0)), 0);
  if (somaPesos > 0) {
    const weighted = etapas.reduce(
      (acc, e) => acc + (e.percentualAvanco || 0) * Math.max(0, Number(e.pesoPercentual || 0)),
      0
    );
    return {
      percentual: Math.round(weighted / somaPesos),
      isPonderado: true,
      somaPesos: Math.round(somaPesos * 100) / 100,
    };
  }
  const avg = etapas.reduce((acc, e) => acc + (e.percentualAvanco || 0), 0) / etapas.length;
  return {
    percentual: Math.round(avg),
    isPonderado: false,
    somaPesos: 0,
  };
};

export const buildEtapasFromTemplate = (
  projetoId: string,
  templateKey: string,
  responsavelPadrao?: string,
  startOrder = 0
): EtapaObra[] => {
  const tpl = STAGE_TEMPLATES[templateKey as StageTemplateKey];
  if (!tpl) return [];
  return tpl.items.map((item, idx) => ({
    id: createEtapaId(),
    projetoId,
    nome: item.nome,
    ordem: startOrder + idx + 1,
    percentualAvanco: 0,
    status: 'nao_iniciada' as const,
    responsavel: responsavelPadrao?.trim() || undefined,
    pesoPercentual: item.pesoPercentual,
    observacoes: item.observacoes,
    fotosDiario: [],
  }));
};

export const distributeEqualStageWeights = (etapas: EtapaObra[]): EtapaObra[] => {
  const n = etapas.length;
  if (n === 0) return [];
  const base = Math.floor((10000 / n)) / 100;
  let running = 0;
  return etapas.map((et, idx) => {
    let peso = base;
    if (idx === n - 1) {
      peso = Math.round((100 - running) * 100) / 100;
    } else {
      running = Math.round((running + base) * 100) / 100;
    }
    return { ...et, pesoPercentual: peso };
  });
};

export const clearStageWeights = (etapas: EtapaObra[]): EtapaObra[] =>
  etapas.map((et) => ({ ...et, pesoPercentual: undefined }));

export const mapEtapaStatusFromApi = (
  status?: string | null,
  percentual?: number
): EtapaObra['status'] => {
  const s = (status || '').toLowerCase().trim();
  if (s.includes('paus')) return 'pausada';
  if (s.includes('conclu') || (percentual !== undefined && percentual >= 100)) return 'concluida';
  if (s.includes('andament') || s.includes('execu') || (percentual !== undefined && percentual > 0)) {
    return 'em_andamento';
  }
  return 'nao_iniciada';
};

export const mapApiEtapaToFrontend = (
  raw: any,
  projetoId: string,
  idx: number
): EtapaObra => {
  const pct = Math.min(100, Math.max(0, Number(raw.percentual ?? raw.percentual_concluido ?? 0)));
  return {
    id: String(raw.id || createEtapaId()),
    projetoId,
    nome: String(raw.nome || raw.nome_etapa || `Etapa ${idx + 1}`),
    ordem: Number(raw.ordem ?? raw.semana ?? idx + 1),
    percentualAvanco: pct,
    dataInicioEstimada: raw.data_inicio || undefined,
    dataFimEstimada: raw.data_fim || undefined,
    status: mapEtapaStatusFromApi(raw.status, pct),
    responsavel: raw.responsavel || undefined,
    orcamentoPrevisto:
      raw.orcamento_previsto !== undefined && raw.orcamento_previsto !== null
        ? Number(raw.orcamento_previsto)
        : undefined,
    pesoPercentual:
      raw.peso_percentual !== undefined && raw.peso_percentual !== null
        ? Number(raw.peso_percentual)
        : undefined,
    observacoes: raw.observacoes || undefined,
    fotosDiario: Array.isArray(raw.fotosDiario) ? raw.fotosDiario : [],
  };
};

export const compressImageFileToDataUrl = (
  file: File,
  maxWidth = 960,
  quality = 0.78
): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const img = new Image();
      img.onerror = () => resolve(result);
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed || result);
        } catch {
          resolve(result);
        }
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
