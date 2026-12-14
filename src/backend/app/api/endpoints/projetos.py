from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import desc, func
from typing import List, Dict, Any, Optional
from datetime import date, datetime
import hashlib
from pydantic import BaseModel, Field

from app.core.database import get_db
from app.models.entities import (
    Cliente,
    ProjetoMacro,
    Projeto,
    Ambiente,
    Cenario,
    EtapaObra,
    DiarioObraRDO,
    ServicoMaoObra,
    PagamentoMaoObra,
    ItemProjeto,
    Material,
    Categoria,
    PlantaProjeto,
    VersaoPlanta,
    Compra,
    NfAlocacaoFase,
    ItemCompra,
    Fornecedor,
)
from app.services.nf_split_service import get_projeto_compras_valor, serialize_alocacoes_compra, signed_nf_value
from app.services.servico_service import get_projeto_servicos_valores, serialize_servico
from app.services.devolucao_service import marcar_item_projeto_status
from app.services.orcamento_sync_service import (
    auto_conciliar_fase,
    canonical_classe,
    get_conciliacao_fase,
    get_item_projeto_meta,
    sincronizar_tetos_fase,
)
from app.services.taxonomia_service import resolve_classe
from app.api.schemas import (
    AmbienteCreateIn,
    AutoConciliarFaseIn,
    ItemProjetoStatusIn,
    SincronizarTetosFaseIn,
)

router = APIRouter()


class ClienteCreateIn(BaseModel):
    id: Optional[str] = None
    nome: str
    tipo: Optional[str] = "Institucional"
    documento: Optional[str] = None
    contato_nome: Optional[str] = None
    telefone: Optional[str] = None
    email: Optional[str] = None
    cidade: Optional[str] = None
    observacoes: Optional[str] = None


class ClienteUpdateIn(BaseModel):
    nome: Optional[str] = None
    tipo: Optional[str] = None
    documento: Optional[str] = None
    contato_nome: Optional[str] = None
    telefone: Optional[str] = None
    email: Optional[str] = None
    cidade: Optional[str] = None
    observacoes: Optional[str] = None


class ProjetoMacroCreateIn(BaseModel):
    id: Optional[str] = None
    cliente_id: str
    nome: str
    descricao: Optional[str] = None
    status: Optional[str] = "Em Andamento"
    pasta_documentos: Optional[str] = None
    data_inicio: Optional[date] = None
    data_previsao_fim: Optional[date] = None


class ProjetoMacroUpdateIn(BaseModel):
    cliente_id: Optional[str] = None
    nome: Optional[str] = None
    descricao: Optional[str] = None
    status: Optional[str] = None
    pasta_documentos: Optional[str] = None
    data_inicio: Optional[date] = None
    data_previsao_fim: Optional[date] = None


class EtapaCreateIn(BaseModel):
    nome: str
    ordem: int = 1
    data_inicio: Optional[date] = None
    data_fim: Optional[date] = None
    percentual_avanco: int = 0
    status: str = "Não Iniciada"


class ProjetoCreateIn(BaseModel):
    id: Optional[str] = None
    cliente_id: Optional[str] = None
    projeto_macro_id: Optional[str] = None
    codigo_obra: Optional[str] = None
    nome: str
    status: Optional[str] = "Planejamento"
    tipo_obra: Optional[str] = None
    endereco_obra: Optional[str] = None
    responsavel_tecnico: Optional[str] = None
    mestre_obra: Optional[str] = None
    regime_contratacao: Optional[str] = None
    area_total_m2: Optional[float] = 0.0
    contingencia_percent: Optional[float] = 10.0
    data_inicio: Optional[date] = None
    data_previsao_fim: Optional[date] = None
    orcamento_teto: Optional[float] = 0.0
    orcamento_mao_obra: Optional[float] = 0.0
    orcamento_materiais: Optional[float] = 0.0
    reserva_tecnica: Optional[float] = 0.0
    descricao: Optional[str] = None
    observacoes_tecnicas: Optional[str] = None
    permissao_edicao_etapas: Optional[bool] = True
    ambientes: Optional[List[AmbienteCreateIn]] = None
    etapas: Optional[List[EtapaCreateIn]] = None


class ProjetoUpdateIn(BaseModel):
    cliente_id: Optional[str] = None
    projeto_macro_id: Optional[str] = None
    codigo_obra: Optional[str] = None
    nome: Optional[str] = None
    status: Optional[str] = None
    tipo_obra: Optional[str] = None
    endereco_obra: Optional[str] = None
    responsavel_tecnico: Optional[str] = None
    mestre_obra: Optional[str] = None
    regime_contratacao: Optional[str] = None
    area_total_m2: Optional[float] = None
    contingencia_percent: Optional[float] = None
    data_inicio: Optional[date] = None
    data_previsao_fim: Optional[date] = None
    orcamento_teto: Optional[float] = None
    orcamento_mao_obra: Optional[float] = None
    orcamento_materiais: Optional[float] = None
    reserva_tecnica: Optional[float] = None
    descricao: Optional[str] = None
    observacoes_tecnicas: Optional[str] = None
    permissao_edicao_etapas: Optional[bool] = None


class ItemProjetoCreateIn(BaseModel):
    ambiente_id: Optional[str] = None
    material_id: Optional[str] = None
    cenario_id: Optional[str] = None
    qtd_necessaria_liquida: float = Field(..., gt=0)
    margem_perda_pct: float = Field(default=10.0, ge=0)
    qtd_embalagem_fechada: Optional[int] = 1
    preco_unitario_estimado: float = Field(default=0.0, ge=0)
    descricao_item: Optional[str] = None
    fabricante_item: Optional[str] = None
    classe_id: Optional[int] = None
    classe_nome: Optional[str] = None
    categoria_nome: Optional[str] = None
    tipo_nome: Optional[str] = None
    unidade: Optional[str] = None
    loja_referencia: Optional[str] = None
    origem_item: Optional[str] = "orcamento_base"
    comprado_manual: Optional[bool] = False
    observacoes: Optional[str] = None


class ItemProjetoUpdateIn(BaseModel):
    qtd_necessaria_liquida: Optional[float] = None
    margem_perda_pct: Optional[float] = None
    qtd_embalagem_fechada: Optional[int] = None
    preco_unitario_estimado: Optional[float] = None
    ambiente_id: Optional[str] = None
    descricao_item: Optional[str] = None
    fabricante_item: Optional[str] = None
    classe_id: Optional[int] = None
    classe_nome: Optional[str] = None
    categoria_nome: Optional[str] = None
    tipo_nome: Optional[str] = None
    unidade: Optional[str] = None
    loja_referencia: Optional[str] = None
    origem_item: Optional[str] = None
    comprado_manual: Optional[bool] = None
    observacoes: Optional[str] = None


def _serialize_etapa(e: EtapaObra) -> Dict[str, Any]:
    return {
        "id": e.id,
        "ordem": e.semana_cronograma or 1,
        "semana": e.semana_cronograma,
        "nome": e.nome_etapa,
        "data_inicio": str(e.data_inicio_prevista) if e.data_inicio_prevista else None,
        "data_fim": str(e.data_fim_prevista) if e.data_fim_prevista else None,
        "status": e.status,
        "percentual": int(e.percentual_concluido or 0),
        "responsavel": e.responsavel,
        "orcamento_previsto": float(e.orcamento_previsto) if e.orcamento_previsto is not None else None,
        "peso_percentual": float(e.peso_percentual) if e.peso_percentual is not None else None,
        "observacoes": e.observacoes,
    }


def _calc_avg_etapas(etapas: List[EtapaObra]) -> float:
    if not etapas:
        return 0.0
    total_peso = sum(float(e.peso_percentual or 0) for e in etapas)
    if total_peso > 0:
        weighted = sum(
            (e.percentual_concluido or 0) * float(e.peso_percentual or 0)
            for e in etapas
        )
        return round(weighted / total_peso, 1)
    return round(sum(e.percentual_concluido or 0 for e in etapas) / len(etapas), 1)


@router.get("/projetos")
def list_projetos(db: Session = Depends(get_db)):
    """Lista todos os projetos cadastrados com métricas consolidadas (pré-carregamento em lote sem N+1)."""
    projetos = db.query(Projeto).order_by(Projeto.id).all()
    if not projetos:
        return []

    amb_counts = {
        pid: cnt
        for pid, cnt in db.query(Ambiente.projeto_id, func.count(Ambiente.id)).group_by(Ambiente.projeto_id).all()
    }
    cenarios_all = db.query(Cenario).all()
    cenario_ativo_by_proj: Dict[str, Cenario] = {}
    for c in cenarios_all:
        if c.ativo or c.projeto_id not in cenario_ativo_by_proj:
            cenario_ativo_by_proj[c.projeto_id] = c

    itens_wbs_counts = {
        cid: cnt
        for cid, cnt in db.query(ItemProjeto.cenario_id, func.count(ItemProjeto.id)).group_by(ItemProjeto.cenario_id).all()
    }
    alloc_counts = {
        pid: cnt
        for pid, cnt in db.query(NfAlocacaoFase.projeto_id, func.count(NfAlocacaoFase.id)).group_by(NfAlocacaoFase.projeto_id).all()
    }
    legacy_compra_counts = {
        pid: cnt
        for pid, cnt in db.query(Compra.projeto_id, func.count(Compra.id)).filter(Compra.projeto_id.isnot(None)).group_by(Compra.projeto_id).all()
    }
    etapas_by_proj: Dict[str, List[EtapaObra]] = {}
    for et in db.query(EtapaObra).order_by(EtapaObra.semana_cronograma).all():
        etapas_by_proj.setdefault(et.projeto_id, []).append(et)

    resultado = []
    for p in projetos:
        total_amb = amb_counts.get(p.id, 0)
        cenario_ativo = cenario_ativo_by_proj.get(p.id)
        total_itens = itens_wbs_counts.get(cenario_ativo.id, 0) if cenario_ativo else 0
        compras_totais = get_projeto_compras_valor(db, p.id)
        servicos_vals = get_projeto_servicos_valores(db, p.id)
        total_compras_count = alloc_counts.get(p.id, 0) or legacy_compra_counts.get(p.id, 0)
        etapas = etapas_by_proj.get(p.id, [])
        avg_conclusao = _calc_avg_etapas(etapas)

        resultado.append({
            "id": p.id,
            "cliente_id": p.cliente_id,
            "projeto_macro_id": p.projeto_macro_id,
            "codigo_obra": p.codigo_obra,
            "nome": p.nome,
            "status": p.status,
            "tipo_obra": p.tipo_obra,
            "endereco_obra": p.endereco_obra,
            "responsavel_tecnico": p.responsavel_tecnico,
            "mestre_obra": p.mestre_obra,
            "regime_contratacao": p.regime_contratacao,
            "area_total_m2": float(p.area_total_m2 or 0),
            "contingencia_percent": float(p.contingencia_percent or 10),
            "data_inicio": str(p.data_inicio) if p.data_inicio else None,
            "data_previsao_fim": str(p.data_previsao_fim) if p.data_previsao_fim else None,
            "orcamento_teto": float(p.orcamento_teto or 0),
            "orcamento_mao_obra": float(p.orcamento_mao_obra or 0),
            "orcamento_materiais": float(p.orcamento_materiais or 0),
            "reserva_tecnica": float(p.reserva_tecnica or 0),
            "descricao": p.descricao,
            "observacoes_tecnicas": p.observacoes_tecnicas,
            "permissao_edicao_etapas": True if p.permissao_edicao_etapas is None else bool(p.permissao_edicao_etapas),
            "total_ambientes": total_amb,
            "total_itens_wbs": total_itens,
            "total_compras_count": total_compras_count,
            "total_compras_valor": float(compras_totais or 0),
            "total_servicos_valor": servicos_vals["contratado"],
            "total_servicos_pago": servicos_vals["pago"],
            "percentual_concluido_medio": avg_conclusao,
            "etapas": [_serialize_etapa(e) for e in etapas],
        })

    return resultado


# ============================================================================
# CLIENTES & PROJETOS MACRO (3 NÍVEIS: CLIENTE -> PROJETO -> OBRAS)
# ============================================================================

@router.get("/clientes")
def list_clientes(db: Session = Depends(get_db)):
    clientes = db.query(Cliente).order_by(Cliente.nome).all()
    return [
        {
            "id": c.id,
            "nome": c.nome,
            "tipo": c.tipo,
            "documento": c.documento,
            "contato_nome": c.contato_nome,
            "telefone": c.telefone,
            "email": c.email,
            "cidade": c.cidade,
            "observacoes": c.observacoes,
            "criado_em": str(c.criado_em) if c.criado_em else None,
        }
        for c in clientes
    ]


@router.post("/clientes")
def create_cliente(payload: ClienteCreateIn, db: Session = Depends(get_db)):
    novo_id = payload.id or f"cli-{int(datetime.utcnow().timestamp())}"
    if db.query(Cliente).filter_by(id=novo_id).first():
        raise HTTPException(status_code=400, detail="Cliente com este ID já existe")
    cli = Cliente(
        id=novo_id,
        nome=payload.nome,
        tipo=payload.tipo or "Institucional",
        documento=payload.documento,
        contato_nome=payload.contato_nome,
        telefone=payload.telefone,
        email=payload.email,
        cidade=payload.cidade,
        observacoes=payload.observacoes,
    )
    db.add(cli)
    db.commit()
    return {"status": "sucesso", "cliente_id": cli.id}


@router.put("/clientes/{cliente_id}")
def update_cliente(cliente_id: str, payload: ClienteUpdateIn, db: Session = Depends(get_db)):
    cli = db.query(Cliente).filter_by(id=cliente_id).first()
    if not cli:
        raise HTTPException(status_code=404, detail="Cliente não encontrado")
    for field in ["nome", "tipo", "documento", "contato_nome", "telefone", "email", "cidade", "observacoes"]:
        val = getattr(payload, field)
        if val is not None:
            setattr(cli, field, val)
    db.commit()
    return {"status": "sucesso"}


@router.delete("/clientes/{cliente_id}")
def delete_cliente(cliente_id: str, db: Session = Depends(get_db)):
    cli = db.query(Cliente).filter_by(id=cliente_id).first()
    if not cli:
        raise HTTPException(status_code=404, detail="Cliente não encontrado")
    obras_count = db.query(Projeto).filter_by(cliente_id=cliente_id).count()
    if obras_count > 0:
        raise HTTPException(
            status_code=400,
            detail=f"Não é possível excluir o cliente pois existem {obras_count} sub-obra(s) vinculada(s).",
        )
    db.delete(cli)
    db.commit()
    return {"status": "sucesso"}


@router.get("/projetos-macro")
def list_projetos_macro(cliente_id: Optional[str] = None, db: Session = Depends(get_db)):
    query = db.query(ProjetoMacro)
    if cliente_id:
        query = query.filter_by(cliente_id=cliente_id)
    macros = query.order_by(ProjetoMacro.nome).all()
    return [
        {
            "id": m.id,
            "cliente_id": m.cliente_id,
            "nome": m.nome,
            "descricao": m.descricao,
            "status": m.status,
            "pasta_documentos": m.pasta_documentos,
            "data_inicio": str(m.data_inicio) if m.data_inicio else None,
            "data_previsao_fim": str(m.data_previsao_fim) if m.data_previsao_fim else None,
        }
        for m in macros
    ]


@router.post("/projetos-macro")
def create_projeto_macro(payload: ProjetoMacroCreateIn, db: Session = Depends(get_db)):
    novo_id = payload.id or f"macro-{int(datetime.utcnow().timestamp())}"
    if db.query(ProjetoMacro).filter_by(id=novo_id).first():
        raise HTTPException(status_code=400, detail="Projeto macro com este ID já existe")
    macro = ProjetoMacro(
        id=novo_id,
        cliente_id=payload.cliente_id,
        nome=payload.nome,
        descricao=payload.descricao,
        status=payload.status or "Em Andamento",
        pasta_documentos=payload.pasta_documentos,
        data_inicio=payload.data_inicio,
        data_previsao_fim=payload.data_previsao_fim,
    )
    db.add(macro)
    db.commit()
    return {"status": "sucesso", "projeto_macro_id": macro.id}


@router.put("/projetos-macro/{macro_id}")
def update_projeto_macro(macro_id: str, payload: ProjetoMacroUpdateIn, db: Session = Depends(get_db)):
    macro = db.query(ProjetoMacro).filter_by(id=macro_id).first()
    if not macro:
        raise HTTPException(status_code=404, detail="Projeto macro não encontrado")
    for field in ["cliente_id", "nome", "descricao", "status", "pasta_documentos", "data_inicio", "data_previsao_fim"]:
        val = getattr(payload, field)
        if val is not None:
            setattr(macro, field, val)
    db.commit()
    return {"status": "sucesso"}


@router.delete("/projetos-macro/{macro_id}")
def delete_projeto_macro(macro_id: str, db: Session = Depends(get_db)):
    macro = db.query(ProjetoMacro).filter_by(id=macro_id).first()
    if not macro:
        raise HTTPException(status_code=404, detail="Projeto macro não encontrado")
    # Desvincula obras filhas antes de remover o agrupador
    obras = db.query(Projeto).filter_by(projeto_macro_id=macro_id).all()
    for obra in obras:
        obra.projeto_macro_id = None
    db.delete(macro)
    db.commit()
    return {"status": "sucesso"}


@router.get("/cockpit/distribuicao")
def get_cockpit_distribuicao(db: Session = Depends(get_db)):
    """Retorna a árvore consolidada Cliente -> Projeto -> Obras para o Cockpit Executivo."""
    clientes = db.query(Cliente).order_by(Cliente.nome).all()
    macros = db.query(ProjetoMacro).all()
    obras = db.query(Projeto).all()

    obras_por_macro: Dict[str, List[Dict[str, Any]]] = {}
    for o in obras:
        compras_totais = get_projeto_compras_valor(db, o.id)
        servicos_vals = get_projeto_servicos_valores(db, o.id)
        etapas = db.query(EtapaObra).filter_by(projeto_id=o.id).all()
        avg_conclusao = _calc_avg_etapas(etapas)
        key = o.projeto_macro_id or "__sem_projeto__"
        obras_por_macro.setdefault(key, []).append({
            "id": o.id,
            "codigo_obra": o.codigo_obra,
            "nome": o.nome,
            "status": o.status,
            "tipo_obra": o.tipo_obra,
            "orcamento_teto": float(o.orcamento_teto or 0),
            "orcamento_mao_obra": float(o.orcamento_mao_obra or 0),
            "orcamento_materiais": float(o.orcamento_materiais or 0),
            "total_compras_valor": float(compras_totais or 0),
            "total_servicos_valor": servicos_vals["contratado"],
            "total_servicos_pago": servicos_vals["pago"],
            "percentual_concluido_medio": avg_conclusao,
        })

    return {
        "clientes": [
            {
                "id": c.id,
                "nome": c.nome,
                "tipo": c.tipo,
                "cidade": c.cidade,
                "projetos": [
                    {
                        "id": m.id,
                        "nome": m.nome,
                        "status": m.status,
                        "obras": obras_por_macro.get(m.id, []),
                    }
                    for m in macros if m.cliente_id == c.id
                ],
            }
            for c in clientes
        ],
        "obras_sem_vinculo": obras_por_macro.get("__sem_projeto__", []),
    }


@router.get("/projetos/{projeto_id}")
def get_projeto_detalhe(projeto_id: str, db: Session = Depends(get_db)):
    """Retorna a árvore WBS completa de um projeto: Ambientes, Cenários com Itens, Etapas, Mão de Obra e Compras."""
    p = db.query(Projeto).filter_by(id=projeto_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Projeto não encontrado")

    ambientes = db.query(Ambiente).filter_by(projeto_id=p.id).all()
    cenarios = db.query(Cenario).filter_by(projeto_id=p.id).all()
    etapas = db.query(EtapaObra).filter_by(projeto_id=p.id).order_by(EtapaObra.semana_cronograma).all()
    mao_obra = db.query(ServicoMaoObra).filter_by(projeto_id=p.id).all()
    plantas = db.query(PlantaProjeto).filter_by(projeto_id=p.id).all()
    compras = db.query(Compra).filter_by(projeto_id=p.id).order_by(desc(Compra.data_compra)).all()

    from app.models.entities import ServicoAlocacaoFase

    allocs_srv = (
        db.query(ServicoAlocacaoFase, ServicoMaoObra)
        .join(ServicoMaoObra, ServicoAlocacaoFase.servico_id == ServicoMaoObra.id)
        .filter(ServicoAlocacaoFase.projeto_id == p.id)
        .all()
    )
    mao_obra_ser = []
    seen_mo_ids = set()
    for _, srv in allocs_srv:
        seen_mo_ids.add(srv.id)
        mao_obra_ser.append(serialize_servico(db, srv, projeto_id_filter=p.id))
    for m in mao_obra:
        if m.id not in seen_mo_ids and not db.query(ServicoAlocacaoFase).filter_by(servico_id=m.id).first():
            mao_obra_ser.append(serialize_servico(db, m, projeto_id_filter=p.id))
    # Montar cenários com seus itens detalhados e resumo de compras vinculadas
    conc = get_conciliacao_fase(db, p.id)
    wbs_conc_map = {row["id"]: row for row in conc["itens_wbs"]}

    cenarios_out = []
    for c in cenarios:
        itens_db = db.query(ItemProjeto).filter_by(cenario_id=c.id).all()
        itens_list = []
        for it in itens_db:
            meta = get_item_projeto_meta(db, it)
            c_info = wbs_conc_map.get(it.id)
            preco_unit = float(it.preco_unitario_estimado or 0)
            qtd_bruta = float(it.qtd_calculada_bruta or 0)
            preco_total = round(preco_unit * qtd_bruta, 2)
            st_item = it.status_item or "ativo"

            qtd_comp_liq = float(c_info["qtd_comprada_liquida"]) if c_info else 0.0
            val_real_liq = float(c_info["valor_realizado_liquido"]) if c_info else 0.0
            desv_val = float(c_info["desvio_valor"]) if c_info else (0.0 if st_item in ("devolvido", "substituido") else -preco_total)
            desv_pct = float(c_info["desvio_pct"]) if c_info else 0.0
            st_sup = c_info["status_suprimento"] if c_info else (st_item if st_item in ("devolvido", "substituido") else ("comprado" if meta["comprado_manual"] else "pendente"))
            comprado = bool(qtd_comp_liq > 0 or meta["comprado_manual"])

            itens_list.append({
                "id": it.id,
                "cenario_id": it.cenario_id,
                "ambiente_id": it.ambiente_id,
                "ambiente_nome": meta["ambiente_nome"],
                "material_id": it.material_id,
                "material_nome": meta["material_nome"],
                "fabricante": meta["fabricante"],
                "classe": meta["classe"],
                "categoria": meta["categoria"],
                "tipo": meta["tipo"],
                "unidade": meta["unidade"],
                "loja_referencia": meta["loja_referencia"],
                "origem_item": meta["origem_item"],
                "comprado_manual": meta["comprado_manual"],
                "observacoes": meta["observacoes"],
                "quantidade_liquida": float(it.qtd_necessaria_liquida or 0),
                "margem_perda_pct": float(it.margem_perda_pct or 0),
                "quantidade_bruta": qtd_bruta,
                "quantidade_embalagem": it.qtd_embalagem_fechada,
                "preco_unitario": preco_unit,
                "preco_total": 0.0 if st_item in ("devolvido", "substituido") else preco_total,
                "comprado": comprado,
                "qtd_comprada_liquida": qtd_comp_liq,
                "valor_realizado_liquido": val_real_liq,
                "desvio_valor": desv_val,
                "desvio_pct": desv_pct,
                "status_suprimento": st_sup,
                "compras_vinculadas_count": len(c_info["compras_vinculadas"]) if c_info else 0,
                "status_item": st_item,
                "substitui_item_id": it.substitui_item_id,
                "motivo_devolucao": it.motivo_devolucao,
            })

        itens_ativos = [i for i in itens_list if i["status_item"] not in ("devolvido", "substituido")]
        cenarios_out.append({
            "id": c.id,
            "nome": c.nome,
            "ativo": c.ativo,
            "total_itens": len(itens_ativos),
            "valor_total_estimado": round(sum(i["preco_total"] for i in itens_ativos), 2),
            "itens": itens_list,
        })

    # Compras resumidas (considerando alocações/splits por fase)
    allocs_projeto = (
        db.query(NfAlocacaoFase, Compra)
        .join(Compra, NfAlocacaoFase.compra_id == Compra.id)
        .filter(NfAlocacaoFase.projeto_id == p.id)
        .order_by(desc(Compra.data_compra))
        .all()
    )
    compras_out = []
    seen_comp_ids = set()
    for al, comp in allocs_projeto:
        seen_comp_ids.add(comp.id)
        forn = db.query(Fornecedor).filter_by(id=comp.fornecedor_id).first()
        val_aloc = signed_nf_value(float(al.valor_alocado or 0), comp.tipo_documento)
        compras_out.append({
            "id": comp.id,
            "fornecedor_id": comp.fornecedor_id,
            "fornecedor_nome": forn.nome if forn else "Não identificado",
            "numero_nf": comp.numero_nf,
            "data_compra": str(comp.data_compra),
            "valor_total": val_aloc,
            "valor_total_nf": signed_nf_value(float(comp.valor_total), comp.tipo_documento),
            "percentual_alocado": float(al.percentual_alocado or 100),
            "alocacoes": serialize_alocacoes_compra(db, comp.id),
            "forma_pagamento": comp.forma_pagamento,
            "quantidade_parcelas": comp.quantidade_parcelas,
            "foto_nf_url": comp.foto_nf_url,
        })
    for comp in compras:
        if comp.id not in seen_comp_ids and not db.query(NfAlocacaoFase).filter_by(compra_id=comp.id).first():
            forn = db.query(Fornecedor).filter_by(id=comp.fornecedor_id).first()
            compras_out.append({
                "id": comp.id,
                "fornecedor_id": comp.fornecedor_id,
                "fornecedor_nome": forn.nome if forn else "Não identificado",
                "numero_nf": comp.numero_nf,
                "data_compra": str(comp.data_compra),
                "valor_total": signed_nf_value(float(comp.valor_total), comp.tipo_documento),
                "valor_total_nf": signed_nf_value(float(comp.valor_total), comp.tipo_documento),
                "percentual_alocado": 100.0,
                "alocacoes": [],
                "forma_pagamento": comp.forma_pagamento,
                "quantidade_parcelas": comp.quantidade_parcelas,
                "foto_nf_url": comp.foto_nf_url,
            })

    return {
        "id": p.id,
        "cliente_id": p.cliente_id,
        "projeto_macro_id": p.projeto_macro_id,
        "codigo_obra": p.codigo_obra,
        "nome": p.nome,
        "status": p.status,
        "tipo_obra": p.tipo_obra,
        "endereco_obra": p.endereco_obra,
        "responsavel_tecnico": p.responsavel_tecnico,
        "mestre_obra": p.mestre_obra,
        "regime_contratacao": p.regime_contratacao,
        "area_total_m2": float(p.area_total_m2 or 0),
        "contingencia_percent": float(p.contingencia_percent or 10),
        "data_inicio": str(p.data_inicio) if p.data_inicio else None,
        "data_previsao_fim": str(p.data_previsao_fim) if p.data_previsao_fim else None,
        "orcamento_teto": float(p.orcamento_teto or 0),
        "orcamento_mao_obra": float(p.orcamento_mao_obra or 0),
        "orcamento_materiais": float(p.orcamento_materiais or 0),
        "reserva_tecnica": float(p.reserva_tecnica or 0),
        "descricao": p.descricao,
        "observacoes_tecnicas": p.observacoes_tecnicas,
        "permissao_edicao_etapas": True if p.permissao_edicao_etapas is None else bool(p.permissao_edicao_etapas),
        "ambientes": [
            {
                "id": a.id,
                "nome": a.nome,
                "area_piso": float(a.area_piso or 0),
                "area_parede": float(a.area_parede or 0),
                "perimetro": float(a.perimetro or 0),
                "planta_id": a.planta_id,
                "versao_planta_id": a.versao_planta_id,
                "coordenadas_quadrante": a.coordenadas_quadrante,
            }
            for a in ambientes
        ],
        "cenarios": cenarios_out,
        "etapas": [_serialize_etapa(e) for e in etapas],
        "mao_de_obra": [
            {
                "id": m["id"],
                "prestador": m["prestador_nome"],
                "escopo": m["titulo"] or m["escopo_etapa"],
                "valor_contratado": float(m["valor_contratado"] or 0),
                "valor_contratado_total": float(m["valor_contratado_total"] or 0),
                "valor_pago": float(m["valor_pago"] or 0),
                "is_split": m["is_split"],
                "percentual_alocado": m["percentual_alocado"],
                "origem_documento": m["origem_documento"],
                "numero_nfse": m["numero_nfse"],
                "status": m["status_label"],
            }
            for m in mao_obra_ser
        ],
        "servicos": mao_obra_ser,
        "compras": compras_out,
        "total_plantas": len(plantas),
    }


@router.get("/projetos/{projeto_id}/itens")
def list_itens_projeto(
    projeto_id: str,
    cenario_id: Optional[str] = None,
    ambiente_id: Optional[str] = None,
    incluir_devolvidos: bool = False,
    db: Session = Depends(get_db),
):
    """Retorna os itens de orçamento WBS de um projeto, opcionalmente filtrados por ambiente ou cenário."""
    p = db.query(Projeto).filter_by(id=projeto_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Projeto não encontrado")

    # Se não foi fornecido cenario_id, selecionar o cenário ativo
    if not cenario_id:
        c_ativo = db.query(Cenario).filter_by(projeto_id=p.id, ativo=True).first()
        if not c_ativo:
            c_ativo = db.query(Cenario).filter_by(projeto_id=p.id).first()
        cenario_id = c_ativo.id if c_ativo else None

    if not cenario_id:
        return []

    query = db.query(ItemProjeto).filter_by(cenario_id=cenario_id)
    if ambiente_id:
        query = query.filter_by(ambiente_id=ambiente_id)

    itens = query.all()
    conc = get_conciliacao_fase(db, p.id)
    wbs_conc_map = {row["id"]: row for row in conc["itens_wbs"]}

    resultado = []
    for it in itens:
        st_item = it.status_item or "ativo"
        if not incluir_devolvidos and st_item in ("devolvido", "substituido"):
            continue
        meta = get_item_projeto_meta(db, it)
        c_info = wbs_conc_map.get(it.id)

        preco_unit = float(it.preco_unitario_estimado or 0)
        qtd_bruta = float(it.qtd_calculada_bruta or 0)
        preco_total = round(preco_unit * qtd_bruta, 2)
        qtd_comp_liq = float(c_info["qtd_comprada_liquida"]) if c_info else 0.0
        val_real_liq = float(c_info["valor_realizado_liquido"]) if c_info else 0.0
        comprado = bool(qtd_comp_liq > 0 or meta["comprado_manual"])

        resultado.append({
            "id": it.id,
            "projeto_id": p.id,
            "cenario_id": it.cenario_id,
            "ambiente_id": it.ambiente_id,
            "ambiente_nome": meta["ambiente_nome"],
            "material_id": it.material_id,
            "material_nome": meta["material_nome"],
            "fabricante": meta["fabricante"],
            "classe": meta["classe"],
            "categoria": meta["categoria"],
            "tipo": meta["tipo"],
            "unidade": meta["unidade"],
            "loja_referencia": meta["loja_referencia"],
            "origem_item": meta["origem_item"],
            "comprado_manual": meta["comprado_manual"],
            "observacoes": meta["observacoes"],
            "quantidade_liquida": float(it.qtd_necessaria_liquida or 0),
            "margem_perda_pct": float(it.margem_perda_pct or 0),
            "quantidade_bruta": qtd_bruta,
            "quantidade_embalagem": it.qtd_embalagem_fechada,
            "preco_unitario": preco_unit,
            "preco_total": 0.0 if st_item in ("devolvido", "substituido") else preco_total,
            "comprado": comprado,
            "qtd_comprada_liquida": qtd_comp_liq,
            "valor_realizado_liquido": val_real_liq,
            "desvio_valor": float(c_info["desvio_valor"]) if c_info else -preco_total,
            "desvio_pct": float(c_info["desvio_pct"]) if c_info else 0.0,
            "status_suprimento": c_info["status_suprimento"] if c_info else ("comprado" if comprado else "pendente"),
            "compras_vinculadas_count": len(c_info["compras_vinculadas"]) if c_info else 0,
            "status_item": st_item,
            "substitui_item_id": it.substitui_item_id,
            "motivo_devolucao": it.motivo_devolucao,
        })

    return resultado


@router.post("/projetos")
def create_projeto(payload: ProjetoCreateIn, db: Session = Depends(get_db)):
    """Cria um novo projeto de reforma / obra civil no PostgreSQL."""
    novo_id = payload.id or f"proj-{int(datetime.utcnow().timestamp())}"
    existente = db.query(Projeto).filter_by(id=novo_id).first()
    if existente:
        raise HTTPException(status_code=400, detail="Projeto com este ID já existe")

    proj = Projeto(
        id=novo_id,
        cliente_id=payload.cliente_id,
        projeto_macro_id=payload.projeto_macro_id,
        codigo_obra=payload.codigo_obra,
        nome=payload.nome,
        status=payload.status or "Planejamento",
        tipo_obra=payload.tipo_obra,
        endereco_obra=payload.endereco_obra,
        responsavel_tecnico=payload.responsavel_tecnico,
        mestre_obra=payload.mestre_obra,
        regime_contratacao=payload.regime_contratacao,
        area_total_m2=payload.area_total_m2 or 0.0,
        contingencia_percent=payload.contingencia_percent if payload.contingencia_percent is not None else 10.0,
        data_inicio=payload.data_inicio,
        data_previsao_fim=payload.data_previsao_fim,
        orcamento_teto=payload.orcamento_teto or 0.0,
        orcamento_mao_obra=payload.orcamento_mao_obra or 0.0,
        orcamento_materiais=payload.orcamento_materiais or 0.0,
        reserva_tecnica=payload.reserva_tecnica or 0.0,
        descricao=payload.descricao,
        observacoes_tecnicas=payload.observacoes_tecnicas,
        permissao_edicao_etapas=True if payload.permissao_edicao_etapas is None else bool(payload.permissao_edicao_etapas),
    )
    db.add(proj)
    db.flush()

    # Criar cenário padrão
    cenario_std = Cenario(
        id=f"cenario-{novo_id}-std",
        projeto_id=proj.id,
        nome="Cenário Executivo Padrão",
        ativo=True,
    )
    db.add(cenario_std)
    db.flush()

    ambientes_criados = []
    for idx, amb_in in enumerate(payload.ambientes or []):
        amb_obj = Ambiente(
            id=amb_in.id or f"amb-{novo_id}-{idx + 1}",
            projeto_id=proj.id,
            nome=amb_in.nome,
            area_piso=amb_in.area_piso or 0.0,
            area_parede=amb_in.area_parede or 0.0,
            perimetro=amb_in.perimetro or 0.0,
        )
        db.add(amb_obj)
        ambientes_criados.append({"id": amb_obj.id, "nome": amb_obj.nome})

    for idx, et_in in enumerate(payload.etapas or []):
        et_obj = EtapaObra(
            id=f"et-{novo_id}-{idx + 1}",
            projeto_id=proj.id,
            nome_etapa=et_in.nome,
            semana_cronograma=et_in.ordem or (idx + 1),
            data_inicio_prevista=et_in.data_inicio,
            data_fim_prevista=et_in.data_fim,
            percentual_concluido=et_in.percentual_avanco or 0,
            status=et_in.status or "Não Iniciada",
        )
        db.add(et_obj)

    db.commit()

    return {
        "status": "sucesso",
        "mensagem": "Projeto criado com sucesso",
        "projeto_id": proj.id,
        "cenario_id": cenario_std.id,
        "ambientes": ambientes_criados,
    }


@router.put("/projetos/{projeto_id}")
def update_projeto(projeto_id: str, payload: ProjetoUpdateIn, db: Session = Depends(get_db)):
    """Atualiza dados cadastrais, orçamentos e prazos de um projeto."""
    proj = db.query(Projeto).filter_by(id=projeto_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Projeto não encontrado")

    nullable_fields = {
        "cliente_id", "projeto_macro_id", "codigo_obra",
        "tipo_obra", "endereco_obra", "responsavel_tecnico", "mestre_obra",
        "regime_contratacao", "data_inicio", "data_previsao_fim",
        "descricao", "observacoes_tecnicas",
    }
    updates = payload.model_dump(exclude_unset=True)
    for field, val in updates.items():
        if field in nullable_fields or val is not None:
            setattr(proj, field, val)

    db.commit()
    return {"status": "sucesso", "mensagem": "Projeto atualizado com sucesso"}


@router.delete("/projetos/{projeto_id}")
def delete_projeto(projeto_id: str, db: Session = Depends(get_db)):
    """Exclui um projeto e seus relacionamentos no PostgreSQL."""
    proj = db.query(Projeto).filter_by(id=projeto_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Projeto não encontrado")

    db.delete(proj)
    db.commit()
    return {"status": "sucesso", "mensagem": f"Projeto {projeto_id} excluído"}


@router.post("/projetos/{projeto_id}/ambientes")
def create_ambiente_projeto(projeto_id: str, payload: AmbienteCreateIn, db: Session = Depends(get_db)):
    """Cria um novo ambiente dentro da fase/obra."""
    proj = db.query(Projeto).filter_by(id=projeto_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Projeto não encontrado")
    amb = Ambiente(
        id=payload.id or f"amb-{projeto_id}-{int(datetime.utcnow().timestamp())}",
        projeto_id=proj.id,
        nome=payload.nome,
        area_piso=payload.area_piso,
        area_parede=payload.area_parede,
        perimetro=payload.perimetro,
    )
    db.add(amb)
    db.commit()
    return {
        "status": "sucesso",
        "ambiente": {
            "id": amb.id,
            "nome": amb.nome,
            "area_piso": float(amb.area_piso or 0),
            "area_parede": float(amb.area_parede or 0),
            "perimetro": float(amb.perimetro or 0),
        },
    }


@router.get("/projetos/{projeto_id}/conciliacao-orcamento")
def get_conciliacao_orcamento_projeto(projeto_id: str, db: Session = Depends(get_db)):
    """Retorna a conciliação fechada entre Orçamento (WBS + Tetos) e Compras (NFs/Itens) da fase."""
    return get_conciliacao_fase(db, projeto_id)


@router.post("/projetos/{projeto_id}/conciliacao-orcamento/auto-vincular")
def post_auto_conciliar_orcamento(
    projeto_id: str,
    payload: AutoConciliarFaseIn,
    db: Session = Depends(get_db),
):
    """Executa preview ou aplicação em lote de conciliação automática entre itens de NF e WBS da fase."""
    res = auto_conciliar_fase(
        db=db,
        projeto_id=projeto_id,
        limiar_confianca=payload.limiar_confianca,
        promover_avulsos=payload.promover_avulsos,
        dry_run=payload.dry_run,
    )
    if not payload.dry_run:
        db.commit()
    return res


@router.post("/projetos/{projeto_id}/conciliacao-orcamento/sincronizar-tetos")
def post_sincronizar_tetos_fase(
    projeto_id: str,
    payload: SincronizarTetosFaseIn,
    db: Session = Depends(get_db),
):
    """Sincroniza explicitamente os tetos da fase (materiais, mão de obra opcional e teto global)."""
    res = sincronizar_tetos_fase(
        db=db,
        projeto_id=projeto_id,
        modo=payload.modo,
        sincronizar_mao_obra=payload.sincronizar_mao_obra,
    )
    db.commit()
    return res


@router.post("/projetos/{projeto_id}/itens")
def add_item_projeto(projeto_id: str, payload: ItemProjetoCreateIn, db: Session = Depends(get_db)):
    """Adiciona um novo material ao WBS de um projeto calculando perda técnica."""
    proj = db.query(Projeto).filter_by(id=projeto_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Projeto não encontrado")

    cenario_id = payload.cenario_id
    if not cenario_id:
        cen = db.query(Cenario).filter_by(projeto_id=proj.id, ativo=True).first()
        if not cen:
            cen = db.query(Cenario).filter_by(projeto_id=proj.id).first()
        if not cen:
            cen = Cenario(id=f"cenario-{proj.id}-std", projeto_id=proj.id, nome="Cenário Executivo Padrão", ativo=True)
            db.add(cen)
            db.flush()
        cenario_id = cen.id

    amb_id = payload.ambiente_id
    if amb_id:
        amb = db.query(Ambiente).filter_by(id=amb_id, projeto_id=proj.id).first()
        if not amb:
            amb = None
    else:
        amb = None
    if not amb:
        amb = db.query(Ambiente).filter_by(projeto_id=proj.id).first()
        if not amb:
            amb = Ambiente(id=f"amb-{proj.id}-geral", projeto_id=proj.id, nome="Área Geral / Obra")
            db.add(amb)
            db.flush()
        amb_id = amb.id

    mat = db.query(Material).filter_by(id=payload.material_id).first() if payload.material_id else None
    if not mat:
        mat = db.query(Material).first()
    if not mat:
        raise HTTPException(status_code=400, detail="Catálogo de materiais vazio")

    # Cálculo da quantidade bruta com perda
    margem = payload.margem_perda_pct
    qtd_liquida = payload.qtd_necessaria_liquida
    qtd_bruta = round(qtd_liquida * (1.0 + (margem / 100.0)), 2)

    cl_obj = resolve_classe(
        db,
        classe_id=payload.classe_id,
        classe_nome=payload.classe_nome,
        fallback_diversos=False,
    )
    novo_item = ItemProjeto(
        ambiente_id=amb_id,
        material_id=mat.id,
        cenario_id=cenario_id,
        qtd_necessaria_liquida=qtd_liquida,
        margem_perda_pct=margem,
        qtd_calculada_bruta=qtd_bruta,
        qtd_embalagem_fechada=payload.qtd_embalagem_fechada or 1,
        preco_unitario_estimado=payload.preco_unitario_estimado,
        descricao_item=payload.descricao_item,
        fabricante_item=payload.fabricante_item,
        classe_id=cl_obj.id if cl_obj else None,
        classe_nome=cl_obj.nome if cl_obj else (canonical_classe(payload.classe_nome) if payload.classe_nome else None),
        categoria_nome=payload.categoria_nome,
        tipo_nome=payload.tipo_nome,
        unidade=payload.unidade or mat.unidade_venda or "un",
        loja_referencia=payload.loja_referencia,
        origem_item=payload.origem_item or "orcamento_base",
        comprado_manual=bool(payload.comprado_manual),
        observacoes=payload.observacoes,
    )
    db.add(novo_item)
    db.commit()
    return {"status": "sucesso", "mensagem": "Item adicionado ao orçamento", "item_id": novo_item.id}


@router.put("/projetos/{projeto_id}/itens/{item_id}")
def update_item_projeto(projeto_id: str, item_id: str, payload: ItemProjetoUpdateIn, db: Session = Depends(get_db)):
    """Atualiza quantidade, perda técnica, descrição, classificação ou preço de um item do WBS."""
    item = db.query(ItemProjeto).filter_by(id=item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item de projeto não encontrado")

    if payload.qtd_necessaria_liquida is not None:
        item.qtd_necessaria_liquida = payload.qtd_necessaria_liquida
    if payload.margem_perda_pct is not None:
        item.margem_perda_pct = payload.margem_perda_pct
    if payload.qtd_embalagem_fechada is not None:
        item.qtd_embalagem_fechada = payload.qtd_embalagem_fechada
    if payload.preco_unitario_estimado is not None:
        item.preco_unitario_estimado = payload.preco_unitario_estimado
    if payload.ambiente_id is not None:
        item.ambiente_id = payload.ambiente_id
    if payload.descricao_item is not None:
        item.descricao_item = payload.descricao_item
    if payload.fabricante_item is not None:
        item.fabricante_item = payload.fabricante_item
    if payload.classe_id is not None or payload.classe_nome is not None:
        cl_upd = resolve_classe(
            db,
            classe_id=payload.classe_id,
            classe_nome=payload.classe_nome,
            fallback_diversos=True,
        )
        if cl_upd:
            item.classe_id = cl_upd.id
            item.classe_nome = cl_upd.nome
    if payload.categoria_nome is not None:
        item.categoria_nome = payload.categoria_nome
    if payload.tipo_nome is not None:
        item.tipo_nome = payload.tipo_nome
    if payload.unidade is not None:
        item.unidade = payload.unidade
    if payload.loja_referencia is not None:
        item.loja_referencia = payload.loja_referencia
    if payload.origem_item is not None:
        item.origem_item = payload.origem_item
    if payload.comprado_manual is not None:
        item.comprado_manual = payload.comprado_manual
    if payload.observacoes is not None:
        item.observacoes = payload.observacoes

    # Recalcular quantidade bruta
    liq = float(item.qtd_necessaria_liquida or 0)
    perda = float(item.margem_perda_pct or 0)
    item.qtd_calculada_bruta = round(liq * (1.0 + (perda / 100.0)), 2)

    db.commit()
    return {"status": "sucesso", "mensagem": "Item atualizado com sucesso"}


@router.patch("/projetos/{projeto_id}/itens/{item_id}/status")
def update_item_projeto_status(
    projeto_id: str,
    item_id: str,
    payload: ItemProjetoStatusIn,
    db: Session = Depends(get_db),
):
    """Marca item da WBS como ativo, devolvido ou substituído (excluindo-o da composição e preço)."""
    it = marcar_item_projeto_status(
        db=db,
        item_id=item_id,
        status_item=payload.status_item,
        motivo=payload.motivo_devolucao,
        substitui_item_id=payload.substitui_item_id,
    )
    db.commit()
    return {
        "status": "sucesso",
        "item_id": it.id,
        "status_item": it.status_item,
    }


@router.delete("/projetos/{projeto_id}/itens/{item_id}")
def delete_item_projeto(projeto_id: str, item_id: str, db: Session = Depends(get_db)):
    """Remove um item do orçamento do projeto."""
    item = db.query(ItemProjeto).filter_by(id=item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item de projeto não encontrado")

    linked_ics = db.query(ItemCompra).filter_by(item_projeto_id=item.id).count()
    if linked_ics > 0:
        raise HTTPException(
            status_code=409,
            detail=f"Não é possível excluir este item WBS: existem {linked_ics} item(ns) de NF vinculados a ele.",
        )

    db.delete(item)
    db.commit()
    return {"status": "sucesso", "mensagem": "Item removido com sucesso"}


class EtapaSyncIn(BaseModel):
    id: str
    nome: str
    ordem: int = 1
    data_inicio: Optional[date] = None
    data_fim: Optional[date] = None
    percentual_avanco: int = 0
    status: str = "nao_iniciada"
    responsavel: Optional[str] = None
    orcamento_previsto: Optional[float] = None
    peso_percentual: Optional[float] = None
    observacoes: Optional[str] = None


def _normalize_etapa_id(raw_id: str) -> str:
    clean = (raw_id or "").strip()
    if len(clean) <= 36 and clean:
        return clean
    return f"et-{hashlib.sha1(clean.encode('utf-8')).hexdigest()[:32]}"


class EtapasBatchIn(BaseModel):
    etapas: List[EtapaSyncIn] = []


def _map_etapa_status_to_db(status_str: str) -> str:
    s = (status_str or "").lower().strip()
    if s == "concluida":
        return "Concluída"
    if s == "em_andamento":
        return "Em Andamento"
    if s == "pausada":
        return "Pausada"
    return "Não Iniciada"


@router.put("/projetos/{projeto_id}/etapas")
def sync_etapas_projeto(projeto_id: str, payload: EtapasBatchIn, db: Session = Depends(get_db)):
    """Sincroniza a lista ordenada de etapas de uma sub-obra/fase."""
    proj = db.query(Projeto).filter_by(id=projeto_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Projeto não encontrado")

    normalized_etapas = [(_normalize_etapa_id(et.id), et) for et in payload.etapas]
    incoming_ids = {norm_id for norm_id, _ in normalized_etapas}
    existing = db.query(EtapaObra).filter_by(projeto_id=projeto_id).all()
    existing_map = {e.id: e for e in existing}

    for old in existing:
        if old.id not in incoming_ids:
            has_rdo = db.query(DiarioObraRDO).filter_by(etapa_obra_id=old.id).first() is not None
            if not has_rdo:
                db.delete(old)

    for norm_id, et in normalized_etapas:
        db_status = _map_etapa_status_to_db(et.status)
        row = existing_map.get(norm_id)
        if row:
            row.nome_etapa = et.nome[:255]
            row.semana_cronograma = et.ordem
            row.data_inicio_prevista = et.data_inicio
            row.data_fim_prevista = et.data_fim
            row.percentual_concluido = max(0, min(100, int(et.percentual_avanco)))
            row.status = db_status
            row.responsavel = et.responsavel[:120] if et.responsavel else None
            row.orcamento_previsto = et.orcamento_previsto
            row.peso_percentual = et.peso_percentual
            row.observacoes = et.observacoes
        else:
            db.add(
                EtapaObra(
                    id=norm_id,
                    projeto_id=projeto_id,
                    nome_etapa=et.nome[:255],
                    semana_cronograma=et.ordem,
                    data_inicio_prevista=et.data_inicio,
                    data_fim_prevista=et.data_fim,
                    percentual_concluido=max(0, min(100, int(et.percentual_avanco))),
                    status=db_status,
                    responsavel=et.responsavel[:120] if et.responsavel else None,
                    orcamento_previsto=et.orcamento_previsto,
                    peso_percentual=et.peso_percentual,
                    observacoes=et.observacoes,
                )
            )

    db.commit()
    return {"status": "sucesso", "total_etapas": len(payload.etapas)}


@router.get("/resumo-obra-2026")
def get_resumo_obra_2026(db: Session = Depends(get_db)):
    """Compatibilidade para tela inicial: retorna o projeto pastoral oficial."""
    return get_projeto_detalhe("proj-icenv-pastoral", db)
