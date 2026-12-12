import React, { useEffect, useState } from 'react';
import { X, FolderPlus, Plus, Trash2, Check, Unlock, Lock } from 'lucide-react';
import { Projeto, Ambiente, Cliente, ProjetoMacro } from '../types';
import { storageService } from '../services/storageService';
import { apiService } from '../services/apiService';
import { createEtapaId } from '../utils/etapasUtils';

interface NewProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProjectCreated: (project: Projeto) => void;
  clientes?: Cliente[];
  projetosMacro?: ProjetoMacro[];
  initialClienteId?: string;
  initialProjetoMacroId?: string;
}

const PRESET_ETAPAS: Record<string, string[]> = {
  reforma_sanitaria: [
    '1. Demolição, Remoções & Limpeza',
    '2. Infraestrutura (Elétrica & Hidráulica)',
    '3. Contrapiso, Impermeabilização & Revestimentos',
    '4. Forro, Louças, Pintura & Entrega',
  ],
  obra_civil: [
    '1. Mobilização & Demolições',
    '2. Alvenaria & Estrutura',
    '3. Instalações MEP (Hidráulica & Elétrica)',
    '4. Revestimentos & Esquadrias',
    '5. Pintura & Acabamentos Finais',
  ],
  acabamento_rapido: [
    '1. Preparação & Regularização de Superfícies',
    '2. Revestimentos & Pintura',
    '3. Instalações Finais & Vistoria',
  ],
};

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  isOpen,
  onClose,
  onProjectCreated,
  clientes: propClientes,
  projetosMacro: propMacros,
  initialClienteId,
  initialProjetoMacroId,
}) => {
  const clientes = propClientes && propClientes.length > 0 ? propClientes : storageService.getClientes();
  const projetosMacro = propMacros && propMacros.length > 0 ? propMacros : storageService.getProjetosMacro();

  const [clienteId, setClienteId] = useState(initialClienteId || clientes[0]?.id || '');
  const [projetoMacroId, setProjetoMacroId] = useState(
    initialProjetoMacroId || projetosMacro[0]?.id || ''
  );
  const [codigoObra, setCodigoObra] = useState('');
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [cliente, setCliente] = useState(clientes[0]?.nome || '');
  const [mestreObra, setMestreObra] = useState('');
  const [areaTotalM2, setAreaTotalM2] = useState<number | ''>(65);
  const [dataPrevisao, setDataPrevisao] = useState(
    new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  );
  const [contingenciaPercent, setContingenciaPercent] = useState<number>(10);
  const [permissaoEdicaoEtapas, setPermissaoEdicaoEtapas] = useState<boolean>(true);

  const [etapasNomes, setEtapasNomes] = useState<string[]>(PRESET_ETAPAS.reforma_sanitaria);
  const [newEtapaNome, setNewEtapaNome] = useState('');

  // Environments
  const [ambientes, setAmbientes] = useState<Array<{ nome: string; areaPisoM2: number }>>([
    { nome: 'Sala de Estar / Jantar', areaPisoM2: 24 },
    { nome: 'Cozinha & Lavanderia', areaPisoM2: 12 },
    { nome: 'Banheiro Social', areaPisoM2: 4.5 },
  ]);

  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomArea, setNewRoomArea] = useState<number | ''>(10);

  useEffect(() => {
    if (!isOpen) return;
    const targetCli = initialClienteId || clientes[0]?.id || '';
    setClienteId(targetCli);
    const cliObj = clientes.find((c) => c.id === targetCli);
    if (cliObj) setCliente(cliObj.nome);
    const firstMacro = projetosMacro.find((m) => m.clienteId === targetCli);
    setProjetoMacroId(initialProjetoMacroId || firstMacro?.id || '');
  }, [isOpen, initialClienteId, initialProjetoMacroId]);

  if (!isOpen) return null;

  const handleAddRoom = () => {
    if (!newRoomName || newRoomArea === '') return;
    setAmbientes([...ambientes, { nome: newRoomName, areaPisoM2: Number(newRoomArea) }]);
    setNewRoomName('');
    setNewRoomArea(10);
  };

  const handleRemoveRoom = (index: number) => {
    setAmbientes(ambientes.filter((_, i) => i !== index));
  };

  const handleAddEtapa = () => {
    if (!newEtapaNome.trim()) return;
    setEtapasNomes([...etapasNomes, newEtapaNome.trim()]);
    setNewEtapaNome('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome) return;

    const projectId = `proj-${Date.now()}`;
    const cenarioPadraoId = `cenario-padrao-${Date.now()}`;
    const cenarioEcoId = `cenario-eco-${Date.now()}`;

    const formattedAmbientes: Ambiente[] = ambientes.map((a, idx) => ({
      id: `amb-${Date.now()}-${idx}`,
      projetoId: projectId,
      nome: a.nome,
      areaPisoM2: a.areaPisoM2,
    }));

    const selectedCliente = clientes.find((c) => c.id === clienteId);
    const formattedEtapas = etapasNomes
      .filter((n) => n.trim().length > 0)
      .map((etNome, idx) => ({
        id: createEtapaId(),
        projetoId: projectId,
        nome: etNome.trim(),
        ordem: idx + 1,
        percentualAvanco: 0,
        responsavel: mestreObra.trim() || undefined,
        status: 'nao_iniciada' as const,
        fotosDiario: [],
      }));

    const newProject: Projeto = {
      id: projectId,
      clienteId: clienteId || undefined,
      projetoMacroId: projetoMacroId || undefined,
      codigoObra: codigoObra.trim() || undefined,
      nome,
      descricao: descricao || 'Sub-obra / fase de reforma e especificação de materiais e serviços',
      cliente: selectedCliente?.nome || cliente || undefined,
      mestreObra: mestreObra.trim() || undefined,
      areaTotalM2: Number(areaTotalM2) || 60,
      dataInicio: new Date().toISOString().split('T')[0],
      dataPrevisao,
      status: 'planejamento',
      contingenciaPercent,
      permissaoEdicaoEtapas,
      cenarioAtivoId: cenarioPadraoId,
      ambientes: formattedAmbientes,
      cenarios: [
        {
          id: cenarioPadraoId,
          projetoId: projectId,
          nome: 'Cenário Padrão / Custo-Benefício',
          itens: [],
        },
        {
          id: cenarioEcoId,
          projetoId: projectId,
          nome: 'Cenário Econômico',
          itens: [],
        },
      ],
      etapas: formattedEtapas,
      servicos: [],
      pagamentosServicos: [],
      compras: [],
      criadoEm: new Date().toISOString(),
      atualizadoEm: new Date().toISOString(),
    };

    storageService.saveProject(newProject);
    storageService.setActiveProjectId(newProject.id);
    void apiService.createProjeto(newProject).then(() => {
      if (formattedEtapas.length > 0) {
        void apiService.syncEtapasProjeto(newProject.id, formattedEtapas);
      }
    });
    onProjectCreated(newProject);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-2xl overflow-hidden flex flex-col shadow-xl animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/90">
          <div className="flex items-center gap-2.5">
            <FolderPlus className="w-5 h-5 text-amber-400" />
            <h3 className="font-bold text-white text-base">Nova Sub-obra / Fase do Projeto</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
          {/* Cliente e Projeto Agrupador */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Cliente
              </label>
              <select
                value={clienteId}
                onChange={(e) => {
                  const id = e.target.value;
                  setClienteId(id);
                  const cObj = clientes.find((c) => c.id === id);
                  if (cObj) setCliente(cObj.nome);
                  const firstM = projetosMacro.find((m) => m.clienteId === id);
                  setProjetoMacroId(firstM ? firstM.id : '');
                }}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              >
                <option value="">Sem cliente vinculado</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Projeto Agrupador
              </label>
              <select
                value={projetoMacroId}
                onChange={(e) => setProjetoMacroId(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              >
                <option value="">Sub-obra avulsa (sem projeto)</option>
                {projetosMacro
                  .filter((m) => !clienteId || m.clienteId === clienteId)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* Código, Nome da Sub-obra e Mestre */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Código Sub-obra
              </label>
              <input
                type="text"
                value={codigoObra}
                onChange={(e) => setCodigoObra(e.target.value)}
                placeholder="OBRA-03"
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Nome da Sub-obra / Fase *
              </label>
              <input
                type="text"
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: 3ª Fase: Cozinha Industrial"
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Mestre / Empreiteiro
              </label>
              <input
                type="text"
                value={mestreObra}
                onChange={(e) => setMestreObra(e.target.value)}
                placeholder="Ex: Wagner"
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* Área Total e Margem */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Área Total (m²) *
              </label>
              <input
                type="number"
                required
                value={areaTotalM2}
                onChange={(e) => setAreaTotalM2(e.target.value === '' ? '' : parseFloat(e.target.value))}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Previsão de Término
              </label>
              <input
                type="date"
                value={dataPrevisao}
                onChange={(e) => setDataPrevisao(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-amber-400 mb-1">
                Margem Contingência (%)
              </label>
              <input
                type="number"
                min="0"
                max="30"
                value={contingenciaPercent}
                onChange={(e) => setContingenciaPercent(parseInt(e.target.value, 10) || 0)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* Governança e Etapas Iniciais */}
          <div className="space-y-2.5 pt-2 border-t border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-200">
                Etapas da Sub-obra ({etapasNomes.length})
              </span>
              <button
                type="button"
                onClick={() => setPermissaoEdicaoEtapas((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                  permissaoEdicaoEtapas
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                }`}
              >
                {permissaoEdicaoEtapas ? (
                  <Unlock className="w-3 h-3" />
                ) : (
                  <Lock className="w-3 h-3" />
                )}
                {permissaoEdicaoEtapas ? 'Edição de etapas liberada' : 'Baseline travada após criação'}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setEtapasNomes(PRESET_ETAPAS.reforma_sanitaria)}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-slate-300 border border-slate-700"
              >
                Preset: Reforma Sanitária
              </button>
              <button
                type="button"
                onClick={() => setEtapasNomes(PRESET_ETAPAS.obra_civil)}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-slate-300 border border-slate-700"
              >
                Preset: Obra Civil
              </button>
              <button
                type="button"
                onClick={() => setEtapasNomes(PRESET_ETAPAS.acabamento_rapido)}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-slate-300 border border-slate-700"
              >
                Preset: Acabamento
              </button>
            </div>

            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {etapasNomes.map((etNome, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-amber-400 w-5 text-center">
                    #{idx + 1}
                  </span>
                  <input
                    type="text"
                    value={etNome}
                    onChange={(e) => {
                      const next = [...etapasNomes];
                      next[idx] = e.target.value;
                      setEtapasNomes(next);
                    }}
                    className="flex-1 bg-slate-800/80 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() => setEtapasNomes(etapasNomes.filter((_, i) => i !== idx))}
                    className="p-1 text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newEtapaNome}
                onChange={(e) => setNewEtapaNome(e.target.value)}
                placeholder="Adicionar etapa personalizada..."
                className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
              />
              <button
                type="button"
                onClick={handleAddEtapa}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-bold rounded-lg border border-slate-700"
              >
                + Etapa
              </button>
            </div>
          </div>

          {/* Ambientes list */}
          <div className="space-y-2 pt-2 border-t border-slate-800">
            <span className="text-xs font-bold text-slate-300 block">
              Ambientes da Sub-obra ({ambientes.length})
            </span>
            <div className="space-y-1.5 max-h-28 overflow-y-auto">
              {ambientes.map((amb, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between bg-slate-800/80 px-3 py-1.5 rounded-lg text-xs"
                >
                  <span className="text-white font-medium">{amb.nome}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-400 font-mono tabular-nums">{amb.areaPisoM2} m²</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveRoom(idx)}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                placeholder="Novo ambiente (ex: Varanda Gourmet)..."
                className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
              />
              <input
                type="number"
                value={newRoomArea}
                onChange={(e) => setNewRoomArea(e.target.value === '' ? '' : parseFloat(e.target.value))}
                placeholder="m²"
                className="w-16 bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white outline-none"
              />
              <button
                type="button"
                onClick={handleAddRoom}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-bold rounded-lg border border-slate-700"
              >
                + Ambiente
              </button>
            </div>
          </div>

          {/* Submit button */}
          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-md active:scale-95 transition-all flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              Criar Sub-obra
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
