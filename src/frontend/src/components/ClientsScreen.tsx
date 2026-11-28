import React, { useState } from 'react';
import { Users, Plus, Building2, MapPin, Phone, Mail, Edit3, Check } from 'lucide-react';
import { Cliente, Projeto, ProjetoMacro } from '../types';

interface ClientsScreenProps {
  clientes: Cliente[];
  projetosMacro: ProjetoMacro[];
  obras: Projeto[];
  onSaveCliente: (cliente: Cliente) => void;
}

export const ClientsScreen: React.FC<ClientsScreenProps> = ({
  clientes,
  projetosMacro,
  obras,
  onSaveCliente,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<Cliente['tipo']>('Institucional');
  const [documento, setDocumento] = useState('');
  const [contatoNome, setContatoNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [cidade, setCidade] = useState('');
  const [observacoes, setObservacoes] = useState('');

  const openNew = () => {
    setEditingId(null);
    setNome('');
    setTipo('Institucional');
    setDocumento('');
    setContatoNome('');
    setTelefone('');
    setEmail('');
    setCidade('');
    setObservacoes('');
    setIsFormOpen(true);
  };

  const openEdit = (c: Cliente) => {
    setEditingId(c.id);
    setNome(c.nome);
    setTipo(c.tipo);
    setDocumento(c.documento || '');
    setContatoNome(c.contatoNome || '');
    setTelefone(c.telefone || '');
    setEmail(c.email || '');
    setCidade(c.cidade || '');
    setObservacoes(c.observacoes || '');
    setIsFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;
    onSaveCliente({
      id: editingId || `cli-${Date.now()}`,
      nome: nome.trim(),
      tipo,
      documento: documento.trim() || undefined,
      contatoNome: contatoNome.trim() || undefined,
      telefone: telefone.trim() || undefined,
      email: email.trim() || undefined,
      cidade: cidade.trim() || undefined,
      observacoes: observacoes.trim() || undefined,
      criadoEm: new Date().toISOString(),
    });
    setIsFormOpen(false);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-16">
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold">
            Áreas Comuns · Cadastro Global
          </span>
          <h1 className="text-xl font-black text-white mt-1 flex items-center gap-2">
            <Users className="w-5 h-5 text-amber-400" />
            <span>Cadastro de Clientes</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Base compartilhada de clientes que agrupam Projetos e Obras no Cockpit.
          </p>
        </div>

        <button
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all active:scale-95"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          Novo Cliente
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {clientes.map((c) => {
          const macroCount = projetosMacro.filter((m) => m.clienteId === c.id).length;
          const obraCount = obras.filter((o) => o.clienteId === c.id).length;
          return (
            <div
              key={c.id}
              className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-400/10 border border-amber-400/20 flex items-center justify-center flex-shrink-0">
                    <Building2 className="w-5 h-5 text-amber-400" />
                  </div>
                  <div>
                    <h2 className="text-sm font-black text-white">{c.nome}</h2>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                        {c.tipo}
                      </span>
                      {c.documento && (
                        <span className="text-[11px] font-mono text-slate-400">{c.documento}</span>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => openEdit(c)}
                  className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800"
                  title="Editar cliente"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400 pt-2 border-t border-slate-800/60">
                {c.cidade && (
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-500" />
                    <span>{c.cidade}</span>
                  </div>
                )}
                {c.telefone && (
                  <div className="flex items-center gap-1.5 font-mono">
                    <Phone className="w-3.5 h-3.5 text-slate-500" />
                    <span>{c.telefone}</span>
                  </div>
                )}
                {c.email && (
                  <div className="flex items-center gap-1.5 col-span-2">
                    <Mail className="w-3.5 h-3.5 text-slate-500" />
                    <span>{c.email}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800/60 text-[11px]">
                <span className="text-slate-400">
                  <strong className="text-white font-mono">{macroCount}</strong> projeto(s) ·{' '}
                  <strong className="text-amber-400 font-mono">{obraCount}</strong> obra(s)
                </span>
                {c.contatoNome && <span className="text-slate-500">Contato: {c.contatoNome}</span>}
              </div>
            </div>
          );
        })}
      </div>

      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-[#0b0f19] border border-slate-800 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-black text-white">
              {editingId ? 'Editar Cliente' : 'Novo Cliente'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Nome / Razão Social
                </label>
                <input
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                  required
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Tipo
                </label>
                <select
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value as Cliente['tipo'])}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="Institucional">Institucional</option>
                  <option value="Residencial">Residencial</option>
                  <option value="Comercial">Comercial</option>
                  <option value="Pessoal">Pessoal</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  CPF / CNPJ
                </label>
                <input
                  type="text"
                  value={documento}
                  onChange={(e) => setDocumento(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Contato Principal
                </label>
                <input
                  type="text"
                  value={contatoNome}
                  onChange={(e) => setContatoNome(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Cidade / UF
                </label>
                <input
                  type="text"
                  value={cidade}
                  onChange={(e) => setCidade(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Telefone
                </label>
                <input
                  type="text"
                  value={telefone}
                  onChange={(e) => setTelefone(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  E-mail
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-900 border border-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950"
              >
                <Check className="w-3.5 h-3.5" />
                Salvar Cliente
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
