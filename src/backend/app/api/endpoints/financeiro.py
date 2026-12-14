from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Body
from sqlalchemy.orm import Session
from sqlalchemy import desc
from typing import List, Dict, Any, Optional
from datetime import date

from app.core.database import get_db
from app.models.entities import (
    Categoria,
    Cenario,
    ClasseMaterial,
    Cliente,
    Projeto,
    Fornecedor,
    Compra,
    NfAlocacaoFase,
    ParcelaPagamento,
    ItemCompra,
    ItemDevolucao,
    ItemProjeto,
    ServicoMaoObra,
    ServicoAlocacaoFase,
    PagamentoMaoObra,
    RegistroAuditoria,
    Material,
)
from app.api.schemas import (
    CompraIn,
    AtualizarPagamentoCompraIn,
    NfSplitRequestIn,
    ScanRepositorioNFsIn,
    IngestaoNotaFiscalResponse,
    ConfirmarIngestaoNFIn,
    DevolucaoCompraIn,
    AplicarCreditoIn,
    VincularItemCompraWbsIn,
    PromoverItemCompraWbsIn,
)
from app.services.invoice_agent import process_invoice_file
from app.services.devolucao_service import (
    aplicar_credito_em_compra,
    list_creditos_cliente,
    registrar_devolucao_compra,
)
from app.services.nf_split_service import (
    apply_nf_split,
    compute_sha256_bytes,
    create_parcelas_for_compra,
    get_projeto_compras_valor,
    resolve_condicao_pagamento,
    scan_repositorio_nfs_folder,
    serialize_alocacoes_compra,
    signed_nf_value,
)
from app.services.servico_service import (
    get_projeto_servicos_valores,
    serialize_servico,
)
from app.services.orcamento_sync_service import (
    canonical_classe,
    get_item_projeto_meta,
    infer_classe_from_descricao,
    promover_item_compra_para_wbs,
    vincular_item_compra_wbs,
)
from app.services.taxonomia_service import get_classes_ordered, resolve_classe

router = APIRouter()


def _check_duplicate_nf(
    db: Session,
    chave_acesso: Optional[str],
    arquivo_hash_sha256: Optional[str],
) -> None:
    if chave_acesso and chave_acesso.strip():
        existing = db.query(Compra).filter_by(chave_acesso=chave_acesso.strip()).first()
        if existing:
            raise HTTPException(
                status_code=409,
                detail=f"Nota Fiscal com chave de acesso '{chave_acesso}' já cadastrada (compra_id={existing.id}).",
            )
    if arquivo_hash_sha256 and arquivo_hash_sha256.strip():
        existing = db.query(Compra).filter_by(arquivo_hash_sha256=arquivo_hash_sha256.strip()).first()
        if existing:
            raise HTTPException(
                status_code=409,
                detail=f"Arquivo fiscal duplicado (mesmo SHA-256) já cadastrado (compra_id={existing.id}).",
            )


def _resolve_cliente_and_macro(
    db: Session,
    cliente_id: Optional[str],
    projeto_macro_id: Optional[str],
    projeto_id: Optional[str],
    alocacoes: Optional[List[Any]] = None,
) -> tuple[Optional[str], Optional[str]]:
    res_cli = cliente_id
    res_macro = projeto_macro_id
    ref_proj_id = projeto_id or (alocacoes[0].projeto_id if alocacoes else None)
    if ref_proj_id and (not res_cli or not res_macro):
        proj = db.query(Projeto).filter_by(id=ref_proj_id).first()
        if proj:
            res_cli = res_cli or proj.cliente_id
            res_macro = res_macro or proj.projeto_macro_id
    return res_cli, res_macro


def _serialize_itens_compra(db: Session, compra_id: str) -> List[Dict[str, Any]]:
    itens_db = db.query(ItemCompra).filter_by(compra_id=compra_id).all()
    if not itens_db:
        devs = db.query(ItemDevolucao).filter_by(compra_devolucao_id=compra_id).all()
        if devs:
            out_dev: List[Dict[str, Any]] = []
            for d in devs:
                orig_ic = db.query(ItemCompra).filter_by(id=d.item_compra_id).first()
                out_dev.append({
                    "id": d.id,
                    "material_id": orig_ic.material_id if orig_ic else "mat-gen-01",
                    "item_projeto_id": orig_ic.item_projeto_id if orig_ic else None,
                    "descricao": orig_ic.descricao_nf if orig_ic else "Item devolvido",
                    "qtd_comprada": float(d.qtd_devolvida or 0),
                    "qtd_devolvida": float(d.qtd_devolvida or 0),
                    "qtd_disponivel_devolucao": 0.0,
                    "preco_unitario_real": float(d.valor_unitario_base or 0),
                    "subtotal": float(d.valor_devolvido_liquido or 0),
                    "valor_devolvido": float(d.valor_devolvido_liquido or 0),
                    "status_item_compra": "devolvido",
                    "projeto_id": d.projeto_id,
                    "alocacao_id": orig_ic.alocacao_id if orig_ic else None,
                })
            return out_dev

    mat_ids = [it.material_id for it in itens_db if it.material_id]
    ip_ids = [it.item_projeto_id for it in itens_db if it.item_projeto_id]
    mats_map = {m.id: m for m in db.query(Material).filter(Material.id.in_(mat_ids)).all()} if mat_ids else {}
    ips_map = {ip.id: ip for ip in db.query(ItemProjeto).filter(ItemProjeto.id.in_(ip_ids)).all()} if ip_ids else {}
    classes_map = {c.id: c for c in get_classes_ordered(db)}
    cats_map = {c.id: c for c in db.query(Categoria).all()}

    out: List[Dict[str, Any]] = []
    for it in itens_db:
        mat = mats_map.get(it.material_id)
        ip_nome = None
        ip_classe = None
        ip_classe_id = None
        if it.item_projeto_id and it.item_projeto_id in ips_map:
            ip = ips_map[it.item_projeto_id]
            meta = get_item_projeto_meta(db, ip, mats_by_id=mats_map, cats_by_id=cats_map, classes_by_id=classes_map)
            ip_nome = meta["material_nome"]
            ip_classe = meta["classe"]
            ip_classe_id = meta["classe_id"]

        if it.classe_id and it.classe_id in classes_map:
            classe_id_eff = it.classe_id
            classe_str_eff = classes_map[it.classe_id].nome
        elif ip_classe_id:
            classe_id_eff = ip_classe_id
            classe_str_eff = ip_classe
        else:
            cl_res = resolve_classe(
                db,
                classe_nome=it.classe_classificacao or infer_classe_from_descricao(it.descricao_nf, db=db),
                fallback_diversos=True,
            )
            classe_id_eff = cl_res.id if cl_res else None
            classe_str_eff = cl_res.nome if cl_res else "Materiais Diversos"

        qtd_comp = float(it.qtd_comprada or 0)
        qtd_dev = float(it.qtd_devolvida or 0)
        v_unit = float(it.preco_unitario_real or 0)
        out.append({
            "id": it.id,
            "material_id": it.material_id,
            "item_projeto_id": it.item_projeto_id,
            "item_projeto_nome": ip_nome,
            "item_projeto_classe": ip_classe,
            "classe_id": classe_id_eff,
            "classe_classificacao": classe_str_eff,
            "descricao": it.descricao_nf or (mat.descricao if mat else "Item da NF"),
            "qtd_comprada": qtd_comp,
            "qtd_devolvida": qtd_dev,
            "qtd_disponivel_devolucao": round(max(0.0, qtd_comp - qtd_dev), 2),
            "preco_unitario_real": v_unit,
            "subtotal": round(qtd_comp * v_unit, 2),
            "valor_devolvido": float(it.valor_devolvido or 0),
            "status_item_compra": it.status_item_compra or "ativo",
            "projeto_id": it.projeto_id,
            "alocacao_id": it.alocacao_id,
        })
    return out


def _serialize_compra(
    db: Session,
    c: Compra,
    fator_rateio: float = 1.0,
    valor_alocado: Optional[float] = None,
    percentual_alocado: Optional[float] = None,
    include_itens: bool = False,
) -> Dict[str, Any]:
    forn = db.query(Fornecedor).filter_by(id=c.fornecedor_id).first()
    parcelas = (
        db.query(ParcelaPagamento)
        .filter_by(compra_id=c.id)
        .order_by(ParcelaPagamento.numero_parcela)
        .all()
    )
    cond, qtd_norm = resolve_condicao_pagamento(
        c.forma_pagamento,
        "a_vista" if (parcelas and len(parcelas) == 1 and parcelas[0].data_vencimento == c.data_compra) else None,
        c.quantidade_parcelas or 1,
    )
    alocacoes = serialize_alocacoes_compra(db, c.id)
    valor_full = float(c.valor_total or 0)
    valor_efetivo = round(valor_alocado, 2) if valor_alocado is not None else valor_full
    cred_utilizado_full = float(c.credito_utilizado or 0)
    cred_utilizado_efetivo = round(cred_utilizado_full * fator_rateio, 2)
    desembolso_liquido = round(max(0.0, valor_efetivo - cred_utilizado_efetivo), 2)

    data_out: Dict[str, Any] = {
        "id": c.id,
        "cliente_id": c.cliente_id,
        "projeto_macro_id": c.projeto_macro_id,
        "projeto_id": c.projeto_id,
        "fornecedor_id": c.fornecedor_id,
        "fornecedor_nome": forn.nome if forn else "Fornecedor não identificado",
        "numero_nf": c.numero_nf,
        "chave_acesso": c.chave_acesso,
        "arquivo_hash_sha256": c.arquivo_hash_sha256,
        "arquivo_repositorio_path": c.arquivo_repositorio_path,
        "tipo_documento": c.tipo_documento or "compra",
        "status_fiscal": c.status_fiscal or "ativa",
        "credito_utilizado": cred_utilizado_efetivo,
        "credito_utilizado_integral": cred_utilizado_full,
        "valor_desembolso_liquido": desembolso_liquido if (c.tipo_documento or "compra") != "devolucao_credito" else 0.0,
        "compra_origem_id": c.compra_origem_id,
        "data_compra": str(c.data_compra),
        "valor_total": signed_nf_value(valor_efetivo, c.tipo_documento),
        "valor_total_nf": signed_nf_value(valor_full, c.tipo_documento),
        "valor_alocado": signed_nf_value(valor_efetivo, c.tipo_documento),
        "percentual_alocado": percentual_alocado if percentual_alocado is not None else (100.0 if len(alocacoes) <= 1 else None),
        "fator_rateio": round(fator_rateio, 6),
        "is_split": len(alocacoes) > 1,
        "alocacoes": alocacoes,
        "valor_frete": float(c.valor_frete or 0),
        "valor_desconto_geral": float(c.valor_desconto_geral or 0),
        "forma_pagamento": c.forma_pagamento,
        "condicao_pagamento": cond,
        "quantidade_parcelas": qtd_norm,
        "foto_nf_url": c.foto_nf_url,
        "observacoes": c.observacoes,
        "parcelas": [
            {
                "id": p.id,
                "numero_parcela": p.numero_parcela,
                "data_vencimento": str(p.data_vencimento),
                "valor_parcela": round(float(p.valor_parcela) * fator_rateio, 2),
                "valor_parcela_integral": float(p.valor_parcela),
                "data_pagamento_efetivo": str(p.data_pagamento_efetivo) if p.data_pagamento_efetivo else None,
                "status": p.status,
            }
            for p in parcelas
        ],
    }
    if include_itens:
        data_out["itens"] = _serialize_itens_compra(db, c.id)
    return data_out


@router.get("/compras")
def list_compras(
    projeto_id: Optional[str] = None,
    cliente_id: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """
    Lista compras registradas.
    - Quando filtrado por `projeto_id`: retorna NFs alocadas à fase via `nf_alocacao_fase` (com valor rateado).
    - Quando filtrado por `cliente_id` ou global: retorna NFs deduplicadas com resumo completo de splits.
    """
    if projeto_id:
        allocs = (
            db.query(NfAlocacaoFase, Compra)
            .join(Compra, NfAlocacaoFase.compra_id == Compra.id)
            .filter(NfAlocacaoFase.projeto_id == projeto_id)
            .order_by(desc(Compra.data_compra))
            .all()
        )
        resultado = []
        seen_compra_ids = set()
        for al, comp in allocs:
            seen_compra_ids.add(comp.id)
            total_nf = float(comp.valor_total or 0)
            val_aloc = float(al.valor_alocado or 0)
            fator = (val_aloc / total_nf) if total_nf > 0 else 1.0
            resultado.append(
                _serialize_compra(
                    db,
                    comp,
                    fator_rateio=fator,
                    valor_alocado=val_aloc,
                    percentual_alocado=float(al.percentual_alocado or 100),
                    include_itens=True,
                )
            )

        # Compatibilidade para compras legadas sem registro em nf_alocacao_fase
        legacy = db.query(Compra).filter_by(projeto_id=projeto_id).order_by(desc(Compra.data_compra)).all()
        for comp in legacy:
            if comp.id not in seen_compra_ids:
                has_any = db.query(NfAlocacaoFase).filter_by(compra_id=comp.id).first()
                if not has_any:
                    resultado.append(_serialize_compra(db, comp, include_itens=True))

        resultado.sort(key=lambda x: x["data_compra"], reverse=True)
        return resultado

    query = db.query(Compra)
    if cliente_id:
        query = query.filter_by(cliente_id=cliente_id)
    compras = query.order_by(desc(Compra.data_compra)).all()
    return [_serialize_compra(db, c, include_itens=True) for c in compras]


@router.post("/compras")
def registrar_compra(payload: CompraIn, db: Session = Depends(get_db)):
    """Registra uma nova compra efetiva (com suporte a alocação única ou split entre fases do cliente)."""
    forn = None
    if payload.fornecedor_id is not None:
        forn = db.query(Fornecedor).filter_by(id=payload.fornecedor_id).first()
        if not forn:
            raise HTTPException(status_code=404, detail="Fornecedor não encontrado")
    elif payload.fornecedor_nome and payload.fornecedor_nome.strip():
        forn_nome = payload.fornecedor_nome.strip()
        forn = db.query(Fornecedor).filter(Fornecedor.nome.ilike(forn_nome)).first()
        if not forn:
            forn = Fornecedor(nome=forn_nome, tipo_parceiro="Loja Física", status="Homologado")
            db.add(forn)
            db.flush()
    else:
        raise HTTPException(status_code=400, detail="Informe fornecedor_id ou fornecedor_nome.")

    _check_duplicate_nf(db, payload.chave_acesso, payload.arquivo_hash_sha256)

    res_cli, res_macro = _resolve_cliente_and_macro(
        db, payload.cliente_id, payload.projeto_macro_id, payload.projeto_id, payload.alocacoes
    )
    cond, num_parcelas = resolve_condicao_pagamento(
        payload.forma_pagamento, payload.condicao_pagamento, payload.quantidade_parcelas
    )
    nova_compra = Compra(
        cliente_id=res_cli,
        projeto_macro_id=res_macro,
        projeto_id=payload.projeto_id,
        fornecedor_id=forn.id,
        numero_nf=payload.numero_nf,
        chave_acesso=payload.chave_acesso,
        arquivo_hash_sha256=payload.arquivo_hash_sha256,
        arquivo_repositorio_path=payload.arquivo_repositorio_path,
        tipo_documento=payload.tipo_documento or "compra",
        compra_origem_id=payload.compra_origem_id,
        data_compra=payload.data_compra,
        valor_total=payload.valor_total,
        valor_frete=payload.valor_frete,
        valor_desconto_geral=payload.valor_desconto_geral,
        forma_pagamento=payload.forma_pagamento,
        quantidade_parcelas=num_parcelas,
        foto_nf_url=payload.foto_nf_url,
        observacoes=payload.observacoes,
    )
    db.add(nova_compra)
    db.flush()

    create_parcelas_for_compra(
        db=db,
        compra_id=nova_compra.id,
        data_compra=payload.data_compra,
        valor_total=float(payload.valor_total),
        forma_pagamento=payload.forma_pagamento,
        condicao_pagamento=cond,
        quantidade_parcelas=num_parcelas,
    )

    if payload.itens:
        for it in payload.itens:
            cl_it = resolve_classe(
                db,
                classe_id=it.classe_id,
                classe_nome=it.classe_classificacao or infer_classe_from_descricao(it.descricao_nf, db=db),
                fallback_diversos=True,
            )
            mat_id = it.material_id
            if not mat_id:
                desc_clean = (it.descricao_nf or "Material Avulso").strip()[:255]
                mat = db.query(Material).filter(Material.descricao.ilike(desc_clean)).first()
                if not mat:
                    cat = (
                        db.query(Categoria).filter_by(classe_id=cl_it.id).order_by(Categoria.id).first()
                        if cl_it
                        else db.query(Categoria).order_by(Categoria.id).first()
                    )
                    mat = Material(
                        categoria_id=cat.id if cat else None,
                        descricao=desc_clean,
                        unidade_venda=(it.unidade or "un").strip() or "un",
                        fator_embalagem=1.0,
                    )
                    db.add(mat)
                    db.flush()
                mat_id = mat.id
            if it.item_projeto_id:
                ip = db.query(ItemProjeto).filter_by(id=it.item_projeto_id).first()
                if ip and not cl_it and ip.classe_id:
                    cl_it = db.query(ClasseMaterial).filter_by(id=ip.classe_id).first()
                if ip:
                    ip.comprado = True
            db.add(
                ItemCompra(
                    compra_id=nova_compra.id,
                    material_id=mat_id,
                    projeto_id=it.projeto_id or payload.projeto_id,
                    descricao_nf=it.descricao_nf,
                    qtd_comprada=it.qtd_comprada,
                    preco_unitario_real=it.preco_unitario_real,
                    item_projeto_id=it.item_projeto_id,
                    classe_id=cl_it.id if cl_it else None,
                    classe_classificacao=cl_it.nome if cl_it else None,
                )
            )
        db.flush()

    # Alocação / Split entre fases
    if payload.alocacoes:
        criterio = "unico" if len(payload.alocacoes) == 1 else "valor_manual"
        apply_nf_split(
            db,
            nova_compra,
            criterio,
            [a.model_dump() for a in payload.alocacoes],
        )
    elif payload.projeto_id:
        apply_nf_split(
            db,
            nova_compra,
            "unico",
            [{"projeto_id": payload.projeto_id}],
        )

    if payload.credito_id:
        aplicar_credito_em_compra(
            db=db,
            credito_id=payload.credito_id,
            compra_destino_id=nova_compra.id,
            valor_aplicado=payload.valor_credito_aplicar,
        )

    db.add(
        RegistroAuditoria(
            usuario_nome="Gestor",
            papel="gestor",
            acao="registro_compra_nf",
            entidade="compra",
            entidade_id=nova_compra.id,
            detalhes={"nf": payload.numero_nf, "valor": payload.valor_total, "fornecedor": forn.nome},
        )
    )

    db.commit()
    return {
        "status": "sucesso",
        "mensagem": f"Compra de R$ {payload.valor_total:.2f} registrada com sucesso!",
        "compra_id": nova_compra.id,
        "alocacoes": serialize_alocacoes_compra(db, nova_compra.id),
    }


@router.patch("/compras/{compra_id}/pagamento")
def atualizar_pagamento_compra(
    compra_id: str,
    payload: AtualizarPagamentoCompraIn,
    db: Session = Depends(get_db),
):
    """Atualiza a forma/condição de pagamento (À vista ou em n vezes) e recalcula as parcelas de desembolso."""
    compra = db.query(Compra).filter_by(id=compra_id).first()
    if not compra:
        raise HTTPException(status_code=404, detail="Compra não encontrada")

    nova_forma = payload.forma_pagamento or compra.forma_pagamento
    cond, num_parcelas = resolve_condicao_pagamento(
        nova_forma, payload.condicao_pagamento, payload.quantidade_parcelas
    )

    compra.forma_pagamento = nova_forma
    compra.quantidade_parcelas = num_parcelas

    db.query(ParcelaPagamento).filter_by(compra_id=compra.id).delete()
    desembolso_liquido = round(max(0.0, float(compra.valor_total or 0) - float(compra.credito_utilizado or 0)), 2)
    if desembolso_liquido > 0 and (compra.tipo_documento or "compra") != "devolucao_credito":
        create_parcelas_for_compra(
            db=db,
            compra_id=compra.id,
            data_compra=compra.data_compra or date.today(),
            valor_total=desembolso_liquido,
            forma_pagamento=nova_forma,
            condicao_pagamento=cond,
            quantidade_parcelas=num_parcelas,
        )
    db.commit()

    return {
        "status": "sucesso",
        "compra_id": compra.id,
        "forma_pagamento": compra.forma_pagamento,
        "condicao_pagamento": cond,
        "quantidade_parcelas": compra.quantidade_parcelas,
    }


@router.post("/compras/{compra_id}/split")
def split_compra_entre_fases(
    compra_id: str,
    payload: NfSplitRequestIn,
    db: Session = Depends(get_db),
):
    """
    Aplica ou atualiza o rateio (split) de uma Nota Fiscal entre fases/obras do mesmo cliente.
    Suporta `unico`, `valor_manual`, `percentual` e `por_item`.
    """
    compra = db.query(Compra).filter_by(id=compra_id).first()
    if not compra:
        raise HTTPException(status_code=404, detail="Compra / NF não encontrada")

    apply_nf_split(
        db=db,
        compra=compra,
        criterio_split=payload.criterio_split,
        alocacoes_in=[a.model_dump() for a in payload.alocacoes],
        itens_alocacoes_in=[i.model_dump() for i in payload.itens_alocacoes],
    )
    db.commit()

    return {
        "status": "sucesso",
        "compra_id": compra.id,
        "valor_total": float(compra.valor_total),
        "criterio_split": payload.criterio_split,
        "alocacoes": serialize_alocacoes_compra(db, compra.id),
    }


@router.post("/compras/{compra_id}/devolucao")
def devolver_compra(
    compra_id: str,
    payload: DevolucaoCompraIn,
    db: Session = Depends(get_db),
):
    """
    Registra devolução total/parcial de materiais: remove os itens da composição/preço da obra
    e gera crédito em loja (ou estorno) para substituição.
    """
    res = registrar_devolucao_compra(
        db=db,
        compra_id=compra_id,
        valor_devolucao=payload.valor_devolucao,
        modalidade=payload.modalidade,
        numero_doc_devolucao=payload.numero_doc_devolucao,
        data_devolucao=payload.data_devolucao,
        motivo=payload.motivo,
        item_projeto_ids=payload.item_projeto_ids,
        itens=[i.model_dump() for i in payload.itens],
        foto_nf_url=payload.foto_nf_url,
    )
    db.commit()
    return res


@router.get("/clientes/{cliente_id}/creditos")
def listar_creditos_fornecedor(cliente_id: str, db: Session = Depends(get_db)):
    """Lista créditos de devolução em loja (disponíveis, parciais e utilizados) por cliente."""
    return list_creditos_cliente(db, cliente_id)


@router.post("/creditos/{credito_id}/aplicar")
def aplicar_credito_substituicao(
    credito_id: str,
    payload: AplicarCreditoIn,
    db: Session = Depends(get_db),
):
    """Aplica crédito em loja numa compra substituta, abatendo o desembolso complementar."""
    res = aplicar_credito_em_compra(
        db=db,
        credito_id=credito_id,
        compra_destino_id=payload.compra_destino_id,
        valor_aplicado=payload.valor_aplicado,
    )
    db.commit()
    return res


@router.get("/compras/parcelas")
def list_fluxo_parcelas(
    projeto_id: Optional[str] = None,
    cliente_id: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """Retorna a visão de desembolso futuro consolidada de parcelas (com rateio quando filtrada por fase)."""
    query = (
        db.query(ParcelaPagamento, Compra, Fornecedor)
        .join(Compra, ParcelaPagamento.compra_id == Compra.id)
        .join(Fornecedor, Compra.fornecedor_id == Fornecedor.id)
    )
    if cliente_id:
        query = query.filter(Compra.cliente_id == cliente_id)

    parcelas = query.order_by(ParcelaPagamento.data_vencimento).all()

    fator_por_compra: Dict[str, float] = {}
    if projeto_id:
        allocs = db.query(NfAlocacaoFase).filter_by(projeto_id=projeto_id).all()
        for al in allocs:
            comp = db.query(Compra).filter_by(id=al.compra_id).first()
            total_nf = float(comp.valor_total or 0) if comp else 0.0
            fator_por_compra[al.compra_id] = (float(al.valor_alocado or 0) / total_nf) if total_nf > 0 else 1.0

    resultado = []
    total_pendente = 0.0
    for p, c, f in parcelas:
        fator = 1.0
        if projeto_id:
            if c.id in fator_por_compra:
                fator = fator_por_compra[c.id]
            elif c.projeto_id == projeto_id and not db.query(NfAlocacaoFase).filter_by(compra_id=c.id).first():
                fator = 1.0
            else:
                continue

        valor_ajustado = round(signed_nf_value(float(p.valor_parcela) * fator, c.tipo_documento), 2)
        if p.status == "Pendente":
            total_pendente += valor_ajustado
        resultado.append({
            "parcela_id": p.id,
            "compra_id": c.id,
            "numero_parcela": p.numero_parcela,
            "total_parcelas": c.quantidade_parcelas,
            "fornecedor": f.nome,
            "numero_nf": c.numero_nf,
            "data_vencimento": str(p.data_vencimento),
            "valor_parcela": valor_ajustado,
            "fator_rateio": round(fator, 6),
            "status": p.status,
            "data_pagamento_efetivo": str(p.data_pagamento_efetivo) if p.data_pagamento_efetivo else None,
        })

    return {
        "total_comprometido_futuro": round(total_pendente, 2),
        "parcelas": resultado,
    }


@router.get("/clientes/{cliente_id}/repositorio-nfs")
def get_repositorio_nfs_cliente(cliente_id: str, db: Session = Depends(get_db)):
    """
    Repositório único de Notas Fiscais de um cliente, sem duplicidade de documentos,
    com visão consolidada dos splits entre fases e cronograma de desembolso do cliente.
    """
    cliente = db.query(Cliente).filter_by(id=cliente_id).first()
    if not cliente:
        raise HTTPException(status_code=404, detail="Cliente não encontrado")

    obras_cliente = db.query(Projeto).filter_by(cliente_id=cliente_id).order_by(Projeto.codigo_obra, Projeto.nome).all()
    obra_ids = [o.id for o in obras_cliente]

    compras_cliente = (
        db.query(Compra)
        .filter(
            (Compra.cliente_id == cliente_id)
            | (Compra.projeto_id.in_(obra_ids) if obra_ids else False)
        )
        .order_by(desc(Compra.data_compra))
        .all()
    )

    nfs_serializadas = []
    total_compras = 0.0
    total_devolucoes = 0.0
    nfs_rateadas = 0
    nfs_pendentes_alocacao = 0
    cronograma_map: Dict[str, Dict[str, Any]] = {}

    for c in compras_cliente:
        item = _serialize_compra(db, c)
        alocs = item["alocacoes"]
        soma_aloc = round(sum(a["valor_alocado"] for a in alocs), 2)
        valor_nf = float(c.valor_total or 0)
        aloc_pendente = len(alocs) == 0 or abs(soma_aloc - valor_nf) > 0.02

        if (c.tipo_documento or "compra") == "devolucao_credito":
            total_devolucoes += abs(valor_nf)
        else:
            total_compras += valor_nf
        if len(alocs) > 1:
            nfs_rateadas += 1
        if aloc_pendente:
            nfs_pendentes_alocacao += 1

        # Itens da NF para permitir split por item e devolução por item na UI
        itens_out = _serialize_itens_compra(db, c.id)

        item["alocacao_pendente"] = aloc_pendente
        item["saldo_nao_alocado"] = round(valor_nf - soma_aloc, 2)
        item["itens"] = itens_out
        nfs_serializadas.append(item)

        for p in item["parcelas"]:
            mes_key = p["data_vencimento"][:7]
            bucket = cronograma_map.setdefault(
                mes_key,
                {"mes_chave": mes_key, "valor_total": 0.0, "quantidade_parcelas": 0},
            )
            bucket["valor_total"] = round(bucket["valor_total"] + float(p["valor_parcela"]), 2)
            bucket["quantidade_parcelas"] += 1

    totais_servicos_fase_map: Dict[str, float] = {
        o.id: get_projeto_servicos_valores(db, o.id)["contratado"]
        for o in obras_cliente
    }

    # NFS-e de Serviços vinculadas ao cliente (origem_documento == 'nfse' ou numero_nfse preenchido)
    if obra_ids:
        alloc_srv_ids = [
            r[0]
            for r in db.query(ServicoAlocacaoFase.servico_id)
            .filter(ServicoAlocacaoFase.projeto_id.in_(obra_ids))
            .distinct()
            .all()
        ]
        servicos_nfse_db = (
            db.query(ServicoMaoObra)
            .filter(
                (ServicoMaoObra.cliente_id == cliente_id)
                | (ServicoMaoObra.projeto_id.in_(obra_ids))
                | (ServicoMaoObra.id.in_(alloc_srv_ids) if alloc_srv_ids else False)
            )
            .filter(
                (ServicoMaoObra.origem_documento == "nfse")
                | (ServicoMaoObra.numero_nfse.isnot(None))
            )
            .order_by(desc(ServicoMaoObra.data_inicio), desc(ServicoMaoObra.criado_em))
            .all()
        )
    else:
        servicos_nfse_db = (
            db.query(ServicoMaoObra)
            .filter(ServicoMaoObra.cliente_id == cliente_id)
            .filter(
                (ServicoMaoObra.origem_documento == "nfse")
                | (ServicoMaoObra.numero_nfse.isnot(None))
            )
            .order_by(desc(ServicoMaoObra.data_inicio), desc(ServicoMaoObra.criado_em))
            .all()
        )

    notas_servicos = [serialize_servico(db, s) for s in servicos_nfse_db]
    valor_total_servicos_nfse = round(
        sum(float(s["valor_contratado_total"] or 0) for s in notas_servicos), 2
    )
    nfse_fase_map: Dict[str, float] = {}
    for ns in notas_servicos:
        for al in ns.get("alocacoes", []):
            pid = al["projeto_id"]
            nfse_fase_map[pid] = round(nfse_fase_map.get(pid, 0.0) + float(al["valor_alocado"] or 0), 2)

    totais_por_fase = [
        {
            "projeto_id": o.id,
            "codigo_obra": o.codigo_obra,
            "nome": o.nome,
            "status": o.status,
            "total_alocado": get_projeto_compras_valor(db, o.id),
            "total_servicos_nfse": nfse_fase_map.get(o.id, 0.0),
            "total_servicos_geral": totais_servicos_fase_map.get(o.id, 0.0),
        }
        for o in obras_cliente
    ]

    creditos_lista = list_creditos_cliente(db, cliente_id)
    creditos_disponiveis = round(
        sum(c["saldo_disponivel"] for c in creditos_lista if c["status"] in ("disponivel", "parcial")),
        2,
    )

    valor_liquido_materiais = round(total_compras - total_devolucoes, 2)
    return {
        "cliente": {
            "id": cliente.id,
            "nome": cliente.nome,
            "tipo": cliente.tipo,
        },
        "resumo": {
            "total_nfs": len(nfs_serializadas),
            "valor_total_compras": round(total_compras, 2),
            "valor_devolucoes": round(total_devolucoes, 2),
            "valor_liquido": valor_liquido_materiais,
            "nfs_rateadas": nfs_rateadas,
            "nfs_pendentes_alocacao": nfs_pendentes_alocacao,
            "creditos_disponiveis_total": creditos_disponiveis,
            "total_nfse_servicos": len(notas_servicos),
            "valor_total_servicos_nfse": valor_total_servicos_nfse,
            "valor_total_geral_nfs": round(valor_liquido_materiais + valor_total_servicos_nfse, 2),
        },
        "totais_por_fase": totais_por_fase,
        "notas_fiscais": nfs_serializadas,
        "notas_servicos": notas_servicos,
        "creditos": creditos_lista,
        "cronograma_desembolso": sorted(cronograma_map.values(), key=lambda x: x["mes_chave"]),
    }


@router.post("/clientes/{cliente_id}/repositorio-nfs/scan")
def scan_repositorio_cliente(
    cliente_id: str,
    payload: Optional[ScanRepositorioNFsIn] = Body(default=None),
    db: Session = Depends(get_db),
):
    """Indexa arquivos de NFs na pasta física do cliente, detectando duplicados por SHA-256."""
    return scan_repositorio_nfs_folder(
        db=db,
        cliente_id=cliente_id,
        pasta_path=payload.pasta_path if payload else None,
    )


@router.get("/relatorios/executivo-financeiro", deprecated=True)
def get_relatorio_executivo_financeiro(projeto_id: Optional[str] = None, db: Session = Depends(get_db)):
    """
    Retorna o balanço executivo consolidado da obra considerando alocações/splits de NFs.
    """
    projeto = db.query(Projeto).filter_by(id=projeto_id).first() if projeto_id else db.query(Projeto).first()
    if not projeto:
        raise HTTPException(status_code=404, detail="Projeto não encontrado")

    total_materiais_realizado = get_projeto_compras_valor(db, projeto.id)
    total_compras_count = db.query(NfAlocacaoFase).filter_by(projeto_id=projeto.id).count()
    if total_compras_count == 0:
        total_compras_count = db.query(Compra).filter_by(projeto_id=projeto.id).count()

    mo_vals = get_projeto_servicos_valores(db, projeto.id)
    total_mo_contratado = mo_vals["contratado"]
    total_mo_pago = mo_vals["pago"]

    total_comprometido_geral = total_materiais_realizado + total_mo_contratado
    saldo_restante_orcamento = float(projeto.orcamento_teto or 0) - total_comprometido_geral
    percentual_orcamento_consumido = (
        (total_comprometido_geral / float(projeto.orcamento_teto)) * 100
        if float(projeto.orcamento_teto or 0) > 0
        else 0
    )

    return {
        "projeto": {
            "id": projeto.id,
            "nome": projeto.nome,
            "status": projeto.status,
            "orcamento_teto": float(projeto.orcamento_teto or 0),
            "reserva_tecnica": float(projeto.reserva_tecnica or 0),
        },
        "metricas_consolidadas": {
            "materiais_orcado": float(projeto.orcamento_materiais or 0),
            "materiais_realizado": total_materiais_realizado,
            "mao_obra_orcado": float(projeto.orcamento_mao_obra or 0),
            "mao_obra_contratado": total_mo_contratado,
            "mao_obra_pago": total_mo_pago,
            "total_comprometido": total_comprometido_geral,
            "saldo_orcamento": saldo_restante_orcamento,
            "percentual_consumido": round(percentual_orcamento_consumido, 1),
            "status_orcamento": "DENTRO_DO_TETO" if saldo_restante_orcamento >= 0 else "AJUSTE_ORCAMENTARIO",
        },
        "distribuicao_percentual": {
            "mao_de_obra_pct": round((total_mo_contratado / total_comprometido_geral) * 100, 1) if total_comprometido_geral > 0 else 0,
            "materiais_pct": round((total_materiais_realizado / total_comprometido_geral) * 100, 1) if total_comprometido_geral > 0 else 0,
        },
        "total_compras_registradas": total_compras_count,
    }


@router.get("/clientes/{cliente_id}/mao-de-obra")
def get_mao_de_obra_cliente(cliente_id: str, db: Session = Depends(get_db)):
    """Retorna contratos de mão de obra/serviços (sem duplicidade, com rateios) e pagamentos datados do cliente."""
    from app.api.endpoints.servicos import get_servicos_cliente

    data = get_servicos_cliente(cliente_id=cliente_id, db=db)
    obras = db.query(Projeto).filter_by(cliente_id=cliente_id).all()
    obra_map = {o.id: o for o in obras}

    contratos_out = []
    for s in data["servicos"]:
        if s["status"] == "cancelado":
            continue
        alocs = s.get("alocacoes") or []
        first_pid = s.get("projeto_id") or (alocs[0]["projeto_id"] if alocs else None)
        cods = [a["codigo_obra"] or a["projeto_nome"] for a in alocs if a.get("codigo_obra") or a.get("projeto_nome")]
        contratos_out.append({
            "id": s["id"],
            "projeto_id": first_pid,
            "codigo_obra": " / ".join(cods) if len(cods) > 1 else (obra_map[first_pid].codigo_obra if first_pid in obra_map else None),
            "projeto_nome": obra_map[first_pid].nome if first_pid in obra_map else None,
            "prestador_nome": s["prestador_nome"],
            "escopo_etapa": s["titulo"] or s["escopo_etapa"],
            "valor_contratado": float(s["valor_contratado_total"] or 0),
            "valor_pago_acumulado": float(s["valor_pago"] or 0),
            "status": s["status_label"],
            "is_split": s["is_split"],
            "alocacoes": alocs,
            "origem_documento": s["origem_documento"],
            "numero_nfse": s["numero_nfse"],
        })

    return {
        "cliente_id": cliente_id,
        "resumo": {
            "total_contratado": data["resumo"]["total_contratado"],
            "total_pago": data["resumo"]["total_pago"],
            "total_programado": data["resumo"]["total_programado"],
            "saldo_restante": data["resumo"]["saldo_restante"],
        },
        "contratos": contratos_out,
        "pagamentos": [
            {
                "id": p["id"],
                "projeto_id": p["projeto_id"],
                "servico_mo_id": p["servico_mo_id"],
                "prestador_nome": p["prestador_nome"],
                "data_pagamento": p["data_pagamento"],
                "valor_pago": float(p["valor_integral"] or p["valor_pago"] or 0),
                "forma_pagamento": p["forma_pagamento_label"],
                "status": p["status_label"],
                "observacoes": p["observacoes"] or p["descricao_parcela"],
            }
            for p in data["pagamentos"]
        ],
    }


@router.post("/compras/ingest-nf", response_model=IngestaoNotaFiscalResponse)
async def ingest_nota_fiscal(
    file: UploadFile = File(...),
    projeto_id: Optional[str] = Form(None),
    db: Session = Depends(get_db),
):
    """
    Ingestão Agêntica de Nota Fiscal / Cupom Fiscal.
    """
    try:
        content = await file.read()
        if not content:
            raise HTTPException(status_code=400, detail="Arquivo vazio ou inválido.")

        resultado = process_invoice_file(
            file_bytes=content,
            filename=file.filename or "nota_fiscal.pdf",
            content_type=file.content_type or "application/octet-stream",
            projeto_id=projeto_id,
            db=db,
        )
        return resultado
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Falha na ingestão agêntica da Nota Fiscal: {str(e)}",
        )


@router.post("/compras/confirm-nf")
def confirmar_compra_ingestao(payload: ConfirmarIngestaoNFIn, db: Session = Depends(get_db)):
    """
    Confirma e persiste a compra auditada a partir da extração da NF / Cupom,
    associando os itens faturados, gerando parcelas e aplicando alocação única ou split entre fases.
    """
    _check_duplicate_nf(db, payload.chave_acesso, payload.arquivo_hash_sha256)

    forn = None
    if payload.cnpj:
        clean_cnpj = "".join(ch for ch in payload.cnpj if ch.isdigit())
        if clean_cnpj:
            for cand in db.query(Fornecedor).filter(Fornecedor.cnpj.isnot(None)).all():
                cand_digits = "".join(ch for ch in (cand.cnpj or "") if ch.isdigit())
                if cand_digits and cand_digits == clean_cnpj:
                    forn = cand
                    break

    if not forn:
        forn = db.query(Fornecedor).filter(Fornecedor.nome.ilike(f"%{payload.fornecedor_nome}%")).first()

    if not forn and payload.fornecedor_nome:
        tokens = [t for t in payload.fornecedor_nome.strip().split() if len(t) >= 4]
        if tokens:
            forn = db.query(Fornecedor).filter(Fornecedor.nome.ilike(f"%{tokens[0]}%")).first()

    if forn and payload.cnpj and not forn.cnpj:
        forn.cnpj = payload.cnpj

    if not forn:
        forn = Fornecedor(
            nome=payload.fornecedor_nome,
            cnpj=payload.cnpj,
            tipo_parceiro="Geral",
        )
        db.add(forn)
        db.flush()

    res_cli, res_macro = _resolve_cliente_and_macro(
        db, payload.cliente_id, payload.projeto_macro_id, payload.projeto_id, payload.alocacoes
    )
    cond, num_parcelas = resolve_condicao_pagamento(
        payload.forma_pagamento, payload.condicao_pagamento, payload.quantidade_parcelas
    )
    repo_path = payload.arquivo_repositorio_path
    if repo_path and "/" not in repo_path and "\\" not in repo_path:
        repo_path = f"04. Rep_NFs/Materiais/{repo_path}"

    nova_compra = Compra(
        cliente_id=res_cli,
        projeto_macro_id=res_macro,
        projeto_id=payload.projeto_id,
        fornecedor_id=forn.id,
        numero_nf=payload.numero_nf,
        chave_acesso=payload.chave_acesso,
        arquivo_hash_sha256=payload.arquivo_hash_sha256,
        arquivo_repositorio_path=repo_path,
        tipo_documento=payload.tipo_documento or "compra",
        compra_origem_id=payload.compra_origem_id,
        data_compra=payload.data_compra,
        valor_total=payload.valor_total,
        valor_frete=payload.valor_frete,
        valor_desconto_geral=payload.valor_desconto_geral,
        forma_pagamento=payload.forma_pagamento,
        quantidade_parcelas=num_parcelas,
        observacoes=payload.observacoes or "Ingerido via Agente Multimodal de Notas Fiscais",
    )
    db.add(nova_compra)
    db.flush()

    create_parcelas_for_compra(
        db=db,
        compra_id=nova_compra.id,
        data_compra=payload.data_compra,
        valor_total=float(payload.valor_total),
        forma_pagamento=payload.forma_pagamento,
        condicao_pagamento=cond,
        quantidade_parcelas=num_parcelas,
    )

    itens_registrados_count = 0
    item_dest_phases = set()
    for it in payload.itens:
        material = db.query(Material).filter(Material.descricao.ilike(f"%{it.descricao[:30]}%")).first()
        if not material:
            material = db.query(Material).first()

        dest_proj = it.projeto_id_destino or payload.projeto_id
        if dest_proj:
            item_dest_phases.add(dest_proj)

        v_unit_real = float(it.valor_unitario or 0)
        if v_unit_real <= 0 and float(it.valor_total or 0) > 0:
            v_unit_real = round(float(it.valor_total) / max(float(it.quantidade or 1), 1.0), 2)
        elif v_unit_real <= 0 and len(payload.itens) == 1 and float(payload.valor_total or 0) > 0:
            base_liq = max(
                0.0,
                float(payload.valor_total)
                - float(payload.valor_frete or 0)
                + float(payload.valor_desconto_geral or 0),
            )
            v_unit_real = round(base_liq / max(float(it.quantidade or 1), 1.0), 2)

        item_projeto_id_valid = None
        if it.item_projeto_id_sugerido:
            cand_ip = db.query(ItemProjeto).filter_by(id=it.item_projeto_id_sugerido).first()
            if cand_ip:
                cand_cen = db.query(Cenario).filter_by(id=cand_ip.cenario_id).first()
                if not dest_proj or not cand_cen or cand_cen.projeto_id == dest_proj:
                    item_projeto_id_valid = cand_ip.id

        raw_classe = (
            it.categoria_sugerida
            if it.categoria_sugerida and it.categoria_sugerida != "Materiais"
            else infer_classe_from_descricao(it.descricao, db=db)
        )
        cl_item_obj = resolve_classe(db, classe_nome=raw_classe, fallback_diversos=True)
        classe_item = cl_item_obj.nome

        item_compra = ItemCompra(
            compra_id=nova_compra.id,
            material_id=material.id if material else "mat-gen-01",
            item_projeto_id=item_projeto_id_valid,
            projeto_id=dest_proj,
            descricao_nf=it.descricao,
            qtd_comprada=it.quantidade,
            preco_unitario_real=v_unit_real,
            classe_id=cl_item_obj.id,
            classe_classificacao=classe_item,
        )
        db.add(item_compra)
        db.flush()
        if getattr(it, "criar_aditivo_wbs", False) and not item_projeto_id_valid and dest_proj:
            promover_item_compra_para_wbs(
                db=db,
                item_compra_id=item_compra.id,
                classe_id=cl_item_obj.id,
                classe_nome=classe_item,
                unidade=it.unidade or "un",
                descricao_item=it.descricao,
            )
        itens_registrados_count += 1
    db.flush()

    # Alocação / Split
    if payload.alocacoes:
        criterio = payload.criterio_split or ("unico" if len(payload.alocacoes) == 1 else "valor_manual")
        apply_nf_split(
            db,
            nova_compra,
            criterio,
            [a.model_dump() for a in payload.alocacoes],
        )
    elif len(item_dest_phases) > 1:
        apply_nf_split(db, nova_compra, "por_item", [])
    elif payload.projeto_id:
        apply_nf_split(db, nova_compra, "unico", [{"projeto_id": payload.projeto_id}])

    if payload.credito_id:
        aplicar_credito_em_compra(
            db=db,
            credito_id=payload.credito_id,
            compra_destino_id=nova_compra.id,
            valor_aplicado=payload.valor_credito_aplicar,
        )

    db.add(
        RegistroAuditoria(
            usuario_nome="Gestor",
            papel="gestor",
            acao="ingestao_agente_nf",
            entidade="compra",
            entidade_id=nova_compra.id,
            detalhes={
                "nf": payload.numero_nf,
                "valor_total": payload.valor_total,
                "fornecedor": forn.nome,
                "itens_count": itens_registrados_count,
            },
        )
    )

    db.commit()
    return {
        "status": "sucesso",
        "mensagem": f"NF {payload.numero_nf or ''} de R$ {payload.valor_total:.2f} lançada com sucesso!",
        "compra_id": nova_compra.id,
        "itens_processados": itens_registrados_count,
        "alocacoes": serialize_alocacoes_compra(db, nova_compra.id),
    }


@router.patch("/financeiro/itens-compra/{item_compra_id}/vincular-wbs")
def patch_vincular_item_compra_wbs(
    item_compra_id: str,
    payload: VincularItemCompraWbsIn,
    db: Session = Depends(get_db),
):
    """Vincula, altera classe ou desvincula um ItemCompra a um ItemProjeto (WBS) da mesma fase."""
    res = vincular_item_compra_wbs(
        db=db,
        item_compra_id=item_compra_id,
        item_projeto_id=payload.item_projeto_id,
        classe_classificacao=payload.classe_classificacao,
        classe_id=payload.classe_id,
    )
    db.commit()
    return res


@router.post("/financeiro/itens-compra/{item_compra_id}/promover-wbs")
def post_promover_item_compra_wbs(
    item_compra_id: str,
    payload: PromoverItemCompraWbsIn,
    db: Session = Depends(get_db),
):
    """Promove um item avulso da NF para item aditivo na WBS da sua fase e já realiza o vínculo."""
    res = promover_item_compra_para_wbs(
        db=db,
        item_compra_id=item_compra_id,
        ambiente_id=payload.ambiente_id,
        classe_nome=payload.classe_nome,
        classe_id=payload.classe_id,
        categoria_nome=payload.categoria_nome,
        tipo_nome=payload.tipo_nome,
        unidade=payload.unidade,
        descricao_item=payload.descricao_item,
        observacoes=payload.observacoes,
    )
    db.commit()
    return res
