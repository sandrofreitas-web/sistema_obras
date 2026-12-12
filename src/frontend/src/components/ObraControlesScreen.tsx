import React, { useEffect, useState } from 'react';
import {
  SlidersHorizontal,
  Save,
  CheckCircle2,
  MapPin,
  UserCheck,
  DollarSign,
  Calendar,
  FolderOpen,
  FileText,
  Hammer,
  Calculator,
  TrendingUp,
  Wrench,
  Lock,
  Unlock,
} from 'lucide-react';
import { Cliente, Projeto, ProjetoMacro } from '../types';
import { TabType } from './Navigation';

interface ObraControlesScreenProps {
  obra: Projeto | null;
  clientes: Cliente[];
  projetosMacro: ProjetoMacro[];
  editModeEnabled?: boolean;
  onSaveObra: (updated: Projeto) => void;
  onNavigateTab: (tab: TabType) => void;
}

export const ObraControlesScreen: React.FC<ObraControlesScreenProps> = ({
  obra,
  clientes,
  projetosMacro,
  editModeEnabled = true,
  onSaveObra,
  onNavigateTab,
}) => {
  const [form, setForm] = useState<Projeto | null>(obra);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setForm(obra);
  }, [obra?.id]);

  if (!form) {
    return (
      <div className="max-w-4xl mx-auto p-8 text-center bg-[#0b0f19] border border-slate-800 rounded-2xl">
        <p className="text-sm text-slate-400">
          Nenhuma obra selecionada. Escolha uma obra no Cockpit para configurar suas características e controles.
        </p>
      </div>
    );
  }

  const availableMacros = projetosMacro.filter(
    (m) => !form.clienteId || m.clienteId === form.clienteId
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModeEnabled) return;
    const clienteObj = clientes.find((c) => c.id === form.clienteId);
    onSaveObra({
      ...form,
      cliente: clienteObj ? clienteObj.nome : form.cliente,
      orcamentoTeto:
        (Number(form.orcamentoMaoObra) || 0) + (Number(form.orcamentoMateriais) || 0) > 0
          ? (Number(form.orcamentoMaoObra) || 0) + (Number(form.orcamentoMateriais) || 0)
          : Number(form.orcamentoTeto) || 0,
      atualizadoEm: new Date().toISOString(),
    });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2500);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-16">
      {/* Cabeçalho da Tela de Controles da Obra */}
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold">
              Características & Parâmetros da Obra
            </span>
            {form.codigoObra && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-200 border border-slate-700 font-bold">
                {form.codigoObra}
              </span>
            )}
          </div>
          <h1 className="text-xl font-black text-white mt-1 flex items-center gap-2">
            <SlidersHorizontal className="w-5 h-5 text-amber-400" />
            <span>{form.nome}</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Configurações independentes desta obra dentro do projeto: equipe, endereço, tetos financeiros e contingência.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('plantas')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800"
          >
            <FileText className="w-3.5 h-3.5 text-sky-400" />
            Engenharia
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('etapas')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800"
          >
            <Hammer className="w-3.5 h-3.5 text-emerald-400" />
            Planejamento
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('orcamento')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800"
          >
            <Calculator className="w-3.5 h-3.5 text-amber-400" />
            Orçamentos
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('servicos')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800"
          >
            <Wrench className="w-3.5 h-3.5 text-sky-400" />
            Serviços
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('execucao')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800"
          >
            <TrendingUp className="w-3.5 h-3.5 text-rose-400" />
            Compras
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Bloco 1: Vínculo e Identificação */}
        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 space-y-4">
          <h2 className="text-xs font-mono uppercase tracking-wider text-slate-300 font-bold flex items-center gap-2">
            <MapPin className="w-4 h-4 text-amber-400" />
            Identificação & Vínculo no Portfólio
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Cliente
              </label>
              <select
                value={form.clienteId || ''}
                onChange={(e) => {
                  const newCliId = e.target.value;
                  const firstMacro = projetosMacro.find((m) => m.clienteId === newCliId);
                  setForm({
                    ...form,
                    clienteId: newCliId,
                    projetoMacroId: firstMacro ? firstMacro.id : '',
                  });
                }}
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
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
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Projeto Agrupador
              </label>
              <select
                value={form.projetoMacroId || ''}
                onChange={(e) => setForm({ ...form, projetoMacroId: e.target.value })}
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              >
                <option value="">Sem projeto agrupador</option>
                {availableMacros.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Código da Obra
              </label>
              <input
                type="text"
                value={form.codigoObra || ''}
                onChange={(e) => setForm({ ...form, codigoObra: e.target.value })}
                placeholder="Ex: OBRA-01"
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
              />
            </div>

            <div className="md:col-span-2">
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Nome da Obra
              </label>
              <input
                type="text"
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                required
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Status Operacional
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as Projeto['status'] })
                }
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              >
                <option value="planejamento">Planejamento</option>
                <option value="em_andamento">Em Andamento</option>
                <option value="pausado">Pausada</option>
                <option value="concluido">Concluída</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Tipo de Obra
              </label>
              <input
                type="text"
                value={form.tipoObra || ''}
                onChange={(e) => setForm({ ...form, tipoObra: e.target.value })}
                placeholder="Ex: Reforma Sanitária, Ampliação"
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Área Total (m²)
              </label>
              <input
                type="number"
                step="0.01"
                value={form.areaTotalM2 || 0}
                onChange={(e) =>
                  setForm({ ...form, areaTotalM2: parseFloat(e.target.value) || 0 })
                }
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Endereço / Local da Obra
              </label>
              <input
                type="text"
                value={form.enderecoObra || ''}
                onChange={(e) => setForm({ ...form, enderecoObra: e.target.value })}
                placeholder="Ex: Casa Pastoral — Fundos"
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>
          </div>
        </div>

        {/* Bloco 2: Equipe, Regime & Prazos */}
        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 space-y-4">
          <h2 className="text-xs font-mono uppercase tracking-wider text-slate-300 font-bold flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-sky-400" />
            Equipe, Contratação & Cronograma
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Responsável Técnico / Gestor
              </label>
              <input
                type="text"
                value={form.responsavelTecnico || ''}
                onChange={(e) => setForm({ ...form, responsavelTecnico: e.target.value })}
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Mestre de Obras / Empreiteiro
              </label>
              <input
                type="text"
                value={form.mestreObra || ''}
                onChange={(e) => setForm({ ...form, mestreObra: e.target.value })}
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Regime de Contratação
              </label>
              <input
                type="text"
                value={form.regimeContratacao || ''}
                onChange={(e) => setForm({ ...form, regimeContratacao: e.target.value })}
                placeholder="Empreitada Mão de Obra + Compra Direta"
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1 flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Data de Início
              </label>
              <input
                type="date"
                value={form.dataInicio || ''}
                onChange={(e) => setForm({ ...form, dataInicio: e.target.value })}
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1 flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Previsão de Término
              </label>
              <input
                type="date"
                value={form.dataPrevisao || ''}
                onChange={(e) => setForm({ ...form, dataPrevisao: e.target.value })}
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1 flex items-center gap-1">
                <FolderOpen className="w-3 h-3" /> Pasta de Documentos
              </label>
              <input
                type="text"
                value={form.pastaDocumentos || ''}
                onChange={(e) => setForm({ ...form, pastaDocumentos: e.target.value })}
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-300 outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-slate-200 block">
                Governança de Etapas desta Sub-obra
              </span>
              <span className="text-[11px] text-slate-400">
                Define se é permitido incluir, editar, reordenar ou excluir etapas no Cronograma e na tela de Clientes.
              </span>
            </div>
            <button
              type="button"
              disabled={!editModeEnabled}
              onClick={() =>
                setForm({
                  ...form,
                  permissaoEdicaoEtapas: !(form.permissaoEdicaoEtapas !== false),
                })
              }
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                form.permissaoEdicaoEtapas !== false
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
              } disabled:opacity-40`}
            >
              {form.permissaoEdicaoEtapas !== false ? (
                <Unlock className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span>
                {form.permissaoEdicaoEtapas !== false
                  ? 'Edição de Etapas Liberada'
                  : 'Baseline Travada'}
              </span>
            </button>
          </div>
        </div>

        {/* Bloco 3: Controles Orçamentários da Obra */}
        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 space-y-4">
          <h2 className="text-xs font-mono uppercase tracking-wider text-slate-300 font-bold flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-400" />
            Controles Financeiros & Margem Técnica
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Teto Mão de Obra (R$)
              </label>
              <input
                type="number"
                step="0.01"
                value={form.orcamentoMaoObra || 0}
                onChange={(e) =>
                  setForm({ ...form, orcamentoMaoObra: parseFloat(e.target.value) || 0 })
                }
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Teto Materiais (R$)
              </label>
              <input
                type="number"
                step="0.01"
                value={form.orcamentoMateriais || 0}
                onChange={(e) =>
                  setForm({ ...form, orcamentoMateriais: parseFloat(e.target.value) || 0 })
                }
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Contingência / Perda (%)
              </label>
              <input
                type="number"
                step="0.5"
                value={form.contingenciaPercent || 0}
                onChange={(e) =>
                  setForm({ ...form, contingenciaPercent: parseFloat(e.target.value) || 0 })
                }
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Reserva Técnica (R$)
              </label>
              <input
                type="number"
                step="0.01"
                value={form.reservaTecnica || 0}
                onChange={(e) =>
                  setForm({ ...form, reservaTecnica: parseFloat(e.target.value) || 0 })
                }
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">
              Escopo & Observações Técnicas da Obra
            </label>
            <textarea
              rows={3}
              value={form.observacoesTecnicas || form.descricao || ''}
              onChange={(e) =>
                setForm({ ...form, observacoesTecnicas: e.target.value })
              }
              className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
            />
          </div>
        </div>

        {/* Barra de Ação */}
        <div className="flex items-center justify-between">
          <div>
            {savedToast && (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                Características e controles da obra salvos.
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={!editModeEnabled}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition-all active:scale-95 disabled:opacity-40"
          >
            <Save className="w-4 h-4" />
            Salvar Controles da Obra
          </button>
        </div>
      </form>
    </div>
  );
};
