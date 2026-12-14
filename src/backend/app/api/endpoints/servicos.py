from datetime import datetime
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import (
    Cliente,
    PagamentoMaoObra,
    Projeto,
    RegistroAuditoria,
    ServicoAlocacaoFase,
    ServicoMaoObra,
)
from app.api.schemas import (
    ConfirmarNfseServicoIn,
    PagamentoServicoIn,
    PagamentoServicoUpdateIn,
    ScanRepositorioNFsIn,
    ServicoCreateIn,
    ServicoProgressoIn,
    ServicoSplitRequestIn,
    ServicoUpdateIn,
)
from app.services.servico_service import (
    apply_servico_split,
    get_projeto_servicos_valores,
    map_status_ui_to_db,
    recalc_servico_pago_acumulado,
    scan_orcamentos_cliente,
    serialize_alocacoes_servico,
    serialize_pagamento,
    serialize_servico,
)

router = APIRouter()


def _resolve_cliente_macro(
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


def _map_pag_forma_to_db(forma: Optional[str]) -> str:
    f = (forma or "pix").lower().strip()
    mapping = {
        "pix": "Pix",
        "transferencia": "Transferência",
        "boleto": "Boleto",
        "cartao_credito": "Cartão Crédito",
        "cartao_debito": "Cartão Débito",
        "dinheiro": "Dinheiro",
    }
    return mapping.get(f, forma or "Pix")


def _map_pag_status_to_db(status: Optional[str]) -> str:
    s = (status or "pago").lower().strip()
    if s == "pago":
        return "Pago"
    if s == "programado":
        return "Programado"
    if s == "pendente":
        return "Pendente"
    return status or "Pago"


@router.get("/servicos")
def list_servicos(
    projeto_id: Optional[str] = None,
    cliente_id: Optional[str] = None,
    origem: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """
    Lista contratos e NFS-e de serviços.
    - Quando filtrado por `projeto_id`: lê `servico_alocacao_fase` e retorna valores e pagamentos rateados.
    - Quando filtrado por `cliente_id` ou global: retorna os serviços deduplicados com o resumo de splits.
    """
    if projeto_id:
        allocs = (
            db.query(ServicoAlocacaoFase, ServicoMaoObra)
            .join(ServicoMaoObra, ServicoAlocacaoFase.servico_id == ServicoMaoObra.id)
            .filter(ServicoAlocacaoFase.projeto_id == projeto_id)
            .all()
        )
        resultado = []
        seen_ids = set()
        for _, srv in allocs:
            if srv.id in seen_ids:
                continue
            if origem and (srv.origem_documento or "orcamento") != origem:
                continue
            seen_ids.add(srv.id)
            resultado.append(serialize_servico(db, srv, projeto_id_filter=projeto_id))

        legacy = db.query(ServicoMaoObra).filter_by(projeto_id=projeto_id).all()
        for srv in legacy:
            if srv.id in seen_ids:
                continue
            if origem and (srv.origem_documento or "orcamento") != origem:
                continue
            has_any = db.query(ServicoAlocacaoFase).filter_by(servico_id=srv.id).first()
            if not has_any:
                resultado.append(serialize_servico(db, srv, projeto_id_filter=projeto_id))

        resultado.sort(key=lambda x: (x.get("codigo_servico") or "", x.get("titulo") or ""))
        return resultado

    query = db.query(ServicoMaoObra)
    if cliente_id:
        obras_cli = db.query(Projeto.id).filter_by(cliente_id=cliente_id).all()
        obra_ids = [o[0] for o in obras_cli]
        if obra_ids:
            alloc_srv_ids = [
                r[0]
                for r in db.query(ServicoAlocacaoFase.servico_id)
                .filter(ServicoAlocacaoFase.projeto_id.in_(obra_ids))
                .distinct()
                .all()
            ]
            query = query.filter(
                (ServicoMaoObra.cliente_id == cliente_id)
                | (ServicoMaoObra.projeto_id.in_(obra_ids))
                | (ServicoMaoObra.id.in_(alloc_srv_ids) if alloc_srv_ids else False)
            )
        else:
            query = query.filter(ServicoMaoObra.cliente_id == cliente_id)

    if origem:
        query = query.filter(ServicoMaoObra.origem_documento == origem)

    servicos = query.order_by(desc(ServicoMaoObra.criado_em)).all()
    return [serialize_servico(db, s) for s in servicos]


@router.get("/clientes/{cliente_id}/servicos")
def get_servicos_cliente(cliente_id: str, db: Session = Depends(get_db)):
    """
    Visão consolidada do Módulo de Serviços por cliente:
    orçamentos, NFS-e de serviços, splits por fase, pagamentos e totais por prestador.
    """
    cliente = db.query(Cliente).filter_by(id=cliente_id).first()
    if not cliente:
        raise HTTPException(status_code=404, detail="Cliente não encontrado")

    obras_cliente = (
        db.query(Projeto)
        .filter_by(cliente_id=cliente_id)
        .order_by(Projeto.codigo_obra, Projeto.nome)
        .all()
    )
    servicos_ser = list_servicos(cliente_id=cliente_id, db=db)

    ativos = [s for s in servicos_ser if s["status"] != "cancelado"]
    total_contratado = round(sum(float(s["valor_contratado_total"]) for s in ativos), 2)
    total_medido = round(sum(float(s["valor_medido"]) for s in ativos), 2)
    total_pago = round(sum(float(s["valor_pago"]) for s in ativos), 2)
    total_programado = round(sum(float(s["valor_programado"]) for s in ativos), 2)
    saldo_restante = round(max(0.0, total_contratado - total_pago), 2)

    por_origem = {
        "orcamento": {
            "count": sum(1 for s in ativos if s["origem_documento"] == "orcamento"),
            "valor": round(sum(s["valor_contratado_total"] for s in ativos if s["origem_documento"] == "orcamento"), 2),
        },
        "nfse": {
            "count": sum(1 for s in ativos if s["origem_documento"] == "nfse"),
            "valor": round(sum(s["valor_contratado_total"] for s in ativos if s["origem_documento"] == "nfse"), 2),
        },
        "manual": {
            "count": sum(1 for s in ativos if s["origem_documento"] == "manual"),
            "valor": round(sum(s["valor_contratado_total"] for s in ativos if s["origem_documento"] == "manual"), 2),
        },
    }

    totais_por_fase = []
    for o in obras_cliente:
        vals = get_projeto_servicos_valores(db, o.id)
        totais_por_fase.append(
            {
                "projeto_id": o.id,
                "codigo_obra": o.codigo_obra,
                "nome": o.nome,
                "status": o.status,
                "orcamento_mao_obra": float(o.orcamento_mao_obra or 0),
                **vals,
            }
        )

    prestador_map: Dict[str, Dict[str, Any]] = {}
    for s in ativos:
        key = (s["prestador_nome"] or "Não informado").strip()
        bucket = prestador_map.setdefault(
            key,
            {
                "prestador": key,
                "cnpj": s.get("cnpj_prestador"),
                "contratado": 0.0,
                "pago": 0.0,
                "programado": 0.0,
                "saldo": 0.0,
                "contratos": [],
            },
        )
        bucket["contratado"] = round(bucket["contratado"] + float(s["valor_contratado_total"]), 2)
        bucket["pago"] = round(bucket["pago"] + float(s["valor_pago"]), 2)
        bucket["programado"] = round(bucket["programado"] + float(s["valor_programado"]), 2)
        bucket["saldo"] = round(max(0.0, bucket["contratado"] - bucket["pago"]), 2)
        bucket["contratos"].append(
            {
                "id": s["id"],
                "codigo_servico": s["codigo_servico"],
                "titulo": s["titulo"],
                "origem_documento": s["origem_documento"],
                "numero_nfse": s["numero_nfse"],
                "valor_contratado": s["valor_contratado_total"],
                "percentual_executado": s["percentual_executado"],
                "is_split": s["is_split"],
                "alocacoes": s["alocacoes"],
            }
        )

    all_pagamentos: List[Dict[str, Any]] = []
    cronograma_map: Dict[str, Dict[str, Any]] = {}
    for s in servicos_ser:
        for p in s["pagamentos"]:
            p_copy = dict(p)
            p_copy["servico_titulo"] = s["titulo"]
            p_copy["codigo_servico"] = s["codigo_servico"]
            p_copy["alocacoes"] = s["alocacoes"]
            all_pagamentos.append(p_copy)

            mes_key = p["data_pagamento"][:7]
            mb = cronograma_map.setdefault(
                mes_key,
                {"mes_chave": mes_key, "valor_pago": 0.0, "valor_programado": 0.0, "total": 0.0},
            )
            if p["status"] == "pago":
                mb["valor_pago"] = round(mb["valor_pago"] + float(p["valor"]), 2)
            else:
                mb["valor_programado"] = round(mb["valor_programado"] + float(p["valor"]), 2)
            mb["total"] = round(mb["valor_pago"] + mb["valor_programado"], 2)

    all_pagamentos.sort(key=lambda x: x["data_pagamento"])

    return {
        "cliente": {"id": cliente.id, "nome": cliente.nome, "tipo": cliente.tipo},
        "resumo": {
            "total_servicos": len(ativos),
            "servicos_rateados": sum(1 for s in ativos if s["is_split"]),
            "total_contratado": total_contratado,
            "total_medido": total_medido,
            "total_pago": total_pago,
            "total_programado": total_programado,
            "saldo_restante": saldo_restante,
            "por_origem": por_origem,
        },
        "totais_por_fase": totais_por_fase,
        "por_prestador": sorted(prestador_map.values(), key=lambda x: x["contratado"], reverse=True),
        "servicos": servicos_ser,
        "pagamentos": all_pagamentos,
        "cronograma_pagamentos": sorted(cronograma_map.values(), key=lambda x: x["mes_chave"]),
    }


@router.post("/servicos")
def create_servico(payload: ServicoCreateIn, db: Session = Depends(get_db)):
    if payload.chave_acesso_nfse and payload.chave_acesso_nfse.strip():
        dup = db.query(ServicoMaoObra).filter_by(chave_acesso_nfse=payload.chave_acesso_nfse.strip()).first()
        if dup:
            raise HTTPException(
                status_code=409,
                detail=f"NFS-e com chave de acesso '{payload.chave_acesso_nfse}' já cadastrada (servico_id={dup.id}).",
            )

    res_cli, res_macro = _resolve_cliente_macro(
        db, payload.cliente_id, payload.projeto_macro_id, payload.projeto_id, payload.alocacoes
    )
    novo_id = payload.id or f"srv-{int(datetime.utcnow().timestamp() * 1000)}"
    srv = ServicoMaoObra(
        id=novo_id,
        cliente_id=res_cli,
        projeto_macro_id=res_macro,
        projeto_id=payload.projeto_id,
        codigo_servico=payload.codigo_servico,
        titulo=payload.titulo.strip(),
        prestador_nome=payload.prestador_nome.strip(),
        prestador_contato=payload.prestador_contato,
        cnpj_prestador=payload.cnpj_prestador,
        escopo_etapa=(payload.escopo_etapa or payload.titulo).strip(),
        categoria=payload.categoria or "empreitada_global",
        regime=payload.regime or "empreitada_fechada",
        etapa_id=payload.etapa_id,
        ambiente_id=payload.ambiente_id,
        unidade=payload.unidade or "vb",
        quantidade=payload.quantidade,
        valor_unitario=payload.valor_unitario if payload.valor_unitario is not None else payload.valor_contratado,
        valor_contratado=payload.valor_contratado,
        valor_pago_acumulado=0.0,
        percentual_executado=max(0, min(100, int(payload.percentual_executado or 0))),
        data_inicio=payload.data_inicio,
        data_previsao_fim=payload.data_previsao_fim,
        status=map_status_ui_to_db(payload.status),
        origem_documento=payload.origem_documento or "orcamento",
        numero_nfse=payload.numero_nfse,
        chave_acesso_nfse=payload.chave_acesso_nfse.strip() if payload.chave_acesso_nfse else None,
        arquivo_repositorio_path=payload.arquivo_repositorio_path,
        arquivo_hash_sha256=payload.arquivo_hash_sha256,
        observacoes=payload.observacoes,
    )
    db.add(srv)
    db.flush()

    if payload.alocacoes:
        crit = payload.criterio_split or ("unico" if len(payload.alocacoes) == 1 else "valor_manual")
        apply_servico_split(db, srv, crit, [a.model_dump() for a in payload.alocacoes])
    elif payload.projeto_id:
        apply_servico_split(db, srv, "unico", [{"projeto_id": payload.projeto_id}])

    db.commit()
    return {
        "status": "sucesso",
        "servico_id": srv.id,
        "servico": serialize_servico(db, srv),
    }


@router.put("/servicos/{servico_id}")
def update_servico(servico_id: str, payload: ServicoUpdateIn, db: Session = Depends(get_db)):
    srv = db.query(ServicoMaoObra).filter_by(id=servico_id).first()
    if not srv:
        raise HTTPException(status_code=404, detail="Serviço não encontrado")

    updates = payload.model_dump(exclude_unset=True)
    old_valor = round(float(srv.valor_contratado or 0), 2)

    for field, val in updates.items():
        if field == "status" and val is not None:
            srv.status = map_status_ui_to_db(val)
        elif field == "percentual_executado" and val is not None:
            srv.percentual_executado = max(0, min(100, int(val)))
        elif field == "chave_acesso_nfse":
            srv.chave_acesso_nfse = val.strip() if isinstance(val, str) and val.strip() else None
        else:
            setattr(srv, field, val)

    if "titulo" in updates and not updates.get("escopo_etapa") and not srv.escopo_etapa:
        srv.escopo_etapa = srv.titulo or ""

    srv.atualizado_em = datetime.utcnow()

    # Se o valor contratado mudou, recalcula proporcionalmente as alocações preservando os percentuais
    new_valor = round(float(srv.valor_contratado or 0), 2)
    if abs(new_valor - old_valor) > 0.009:
        allocs = (
            db.query(ServicoAlocacaoFase)
            .filter_by(servico_id=srv.id)
            .order_by(ServicoAlocacaoFase.id)
            .all()
        )
        if allocs:
            acumulado = 0.0
            for idx, al in enumerate(allocs):
                if idx < len(allocs) - 1:
                    v = round(new_valor * (float(al.percentual_alocado or 0) / 100.0), 2)
                    al.valor_alocado = v
                    acumulado += v
                else:
                    al.valor_alocado = round(new_valor - acumulado, 2)

    if "prestador_nome" in updates and updates["prestador_nome"]:
        db.query(PagamentoMaoObra).filter_by(servico_mo_id=srv.id).update(
            {"prestador_nome": srv.prestador_nome}
        )

    db.commit()
    return {"status": "sucesso", "servico": serialize_servico(db, srv)}


@router.patch("/servicos/{servico_id}/progresso")
def update_servico_progresso(
    servico_id: str,
    payload: ServicoProgressoIn,
    db: Session = Depends(get_db),
):
    srv = db.query(ServicoMaoObra).filter_by(id=servico_id).first()
    if not srv:
        raise HTTPException(status_code=404, detail="Serviço não encontrado")

    pct = max(0, min(100, int(payload.percentual_executado)))
    srv.percentual_executado = pct
    cur_ui = serialize_servico(db, srv)["status"]
    if pct >= 100:
        srv.status = "Concluído"
    elif pct > 0 and cur_ui in ("cotacao", "contratado"):
        srv.status = "Em Execução"
    srv.atualizado_em = datetime.utcnow()

    db.commit()
    return {"status": "sucesso", "servico": serialize_servico(db, srv)}


@router.delete("/servicos/{servico_id}")
def delete_servico(servico_id: str, db: Session = Depends(get_db)):
    srv = db.query(ServicoMaoObra).filter_by(id=servico_id).first()
    if not srv:
        raise HTTPException(status_code=404, detail="Serviço não encontrado")
    db.delete(srv)
    db.commit()
    return {"status": "sucesso", "servico_id": servico_id}


@router.post("/servicos/{servico_id}/split")
def split_servico_entre_fases(
    servico_id: str,
    payload: ServicoSplitRequestIn,
    db: Session = Depends(get_db),
):
    """Aplica ou atualiza o rateio (split) de um serviço / NFS-e entre fases do mesmo cliente."""
    srv = db.query(ServicoMaoObra).filter_by(id=servico_id).first()
    if not srv:
        raise HTTPException(status_code=404, detail="Serviço não encontrado")

    apply_servico_split(
        db=db,
        servico=srv,
        criterio_split=payload.criterio_split,
        alocacoes_in=[a.model_dump() for a in payload.alocacoes],
    )
    db.commit()
    return {
        "status": "sucesso",
        "servico_id": srv.id,
        "valor_contratado": float(srv.valor_contratado or 0),
        "criterio_split": payload.criterio_split,
        "alocacoes": serialize_alocacoes_servico(db, srv.id),
    }


@router.post("/servicos/{servico_id}/pagamentos")
def create_pagamento_servico(
    servico_id: str,
    payload: PagamentoServicoIn,
    db: Session = Depends(get_db),
):
    srv = db.query(ServicoMaoObra).filter_by(id=servico_id).first()
    if not srv:
        raise HTTPException(status_code=404, detail="Serviço não encontrado")

    first_alloc = db.query(ServicoAlocacaoFase).filter_by(servico_id=srv.id).first()
    proj_id = payload.projeto_id or srv.projeto_id or (first_alloc.projeto_id if first_alloc else None)

    novo_pag = PagamentoMaoObra(
        id=f"pag-{int(datetime.utcnow().timestamp() * 1000)}",
        cliente_id=srv.cliente_id,
        projeto_id=proj_id,
        servico_mo_id=srv.id,
        prestador_nome=(payload.prestador_nome or srv.prestador_nome).strip(),
        descricao_parcela=(payload.descricao_parcela or f"Parcela — {srv.titulo or srv.escopo_etapa}")[:200],
        data_pagamento=payload.data_pagamento,
        valor_pago=payload.valor_pago,
        forma_pagamento=_map_pag_forma_to_db(payload.forma_pagamento),
        status=_map_pag_status_to_db(payload.status),
        numero_nfse=payload.numero_nfse or srv.numero_nfse,
        arquivo_comprovante_path=payload.arquivo_comprovante_path,
        observacoes=payload.observacoes,
    )
    db.add(novo_pag)
    db.flush()
    recalc_servico_pago_acumulado(db, srv.id)
    db.commit()
    return {
        "status": "sucesso",
        "pagamento": serialize_pagamento(novo_pag),
        "servico": serialize_servico(db, srv),
    }


@router.put("/servicos/pagamentos/{pagamento_id}")
def update_pagamento_servico(
    pagamento_id: str,
    payload: PagamentoServicoUpdateIn,
    db: Session = Depends(get_db),
):
    pag = db.query(PagamentoMaoObra).filter_by(id=pagamento_id).first()
    if not pag:
        raise HTTPException(status_code=404, detail="Pagamento de serviço não encontrado")

    old_srv_id = pag.servico_mo_id
    updates = payload.model_dump(exclude_unset=True)
    for field, val in updates.items():
        if field == "forma_pagamento" and val is not None:
            pag.forma_pagamento = _map_pag_forma_to_db(val)
        elif field == "status" and val is not None:
            pag.status = _map_pag_status_to_db(val)
        else:
            setattr(pag, field, val)

    db.flush()
    if old_srv_id:
        recalc_servico_pago_acumulado(db, old_srv_id)
    if pag.servico_mo_id and pag.servico_mo_id != old_srv_id:
        recalc_servico_pago_acumulado(db, pag.servico_mo_id)
    db.commit()

    return {"status": "sucesso", "pagamento": serialize_pagamento(pag)}


@router.delete("/servicos/pagamentos/{pagamento_id}")
def delete_pagamento_servico(pagamento_id: str, db: Session = Depends(get_db)):
    pag = db.query(PagamentoMaoObra).filter_by(id=pagamento_id).first()
    if not pag:
        raise HTTPException(status_code=404, detail="Pagamento de serviço não encontrado")
    srv_id = pag.servico_mo_id
    db.delete(pag)
    db.flush()
    if srv_id:
        recalc_servico_pago_acumulado(db, srv_id)
    db.commit()
    return {"status": "sucesso", "pagamento_id": pagamento_id}


@router.post("/servicos/confirm-nfse")
def confirmar_nfse_servico(payload: ConfirmarNfseServicoIn, db: Session = Depends(get_db)):
    """
    Confirma e persiste uma NFS-e de serviço ingerida pelo agente multimodal,
    com deduplicação por chave_acesso_nfse / SHA-256, alocação ou split entre fases,
    e criação opcional do pagamento vinculado.
    """
    if payload.chave_acesso_nfse and payload.chave_acesso_nfse.strip():
        dup = db.query(ServicoMaoObra).filter_by(chave_acesso_nfse=payload.chave_acesso_nfse.strip()).first()
        if dup:
            raise HTTPException(
                status_code=409,
                detail=f"NFS-e com chave de acesso '{payload.chave_acesso_nfse}' já cadastrada (servico_id={dup.id}).",
            )
    if payload.arquivo_hash_sha256 and payload.arquivo_hash_sha256.strip():
        dup = db.query(ServicoMaoObra).filter_by(arquivo_hash_sha256=payload.arquivo_hash_sha256.strip()).first()
        if dup:
            raise HTTPException(
                status_code=409,
                detail=f"Arquivo de NFS-e duplicado (mesmo SHA-256) já cadastrado (servico_id={dup.id}).",
            )

    res_cli, res_macro = _resolve_cliente_macro(
        db, payload.cliente_id, payload.projeto_macro_id, payload.projeto_id, payload.alocacoes
    )
    novo_id = f"nfse-{int(datetime.utcnow().timestamp() * 1000)}"
    titulo_final = (
        payload.titulo
        or f"NFS-e {payload.numero_nfse or 'S/N'} — {payload.prestador_nome}"
    )[:200]
    repo_path = payload.arquivo_repositorio_path
    if repo_path and "/" not in repo_path and "\\" not in repo_path:
        repo_path = f"04. Rep_NFs/Serviços/{repo_path}"

    srv = ServicoMaoObra(
        id=novo_id,
        cliente_id=res_cli,
        projeto_macro_id=res_macro,
        projeto_id=payload.projeto_id,
        codigo_servico=f"NFSE-{payload.numero_nfse}" if payload.numero_nfse else "NFSE",
        titulo=titulo_final,
        prestador_nome=payload.prestador_nome.strip(),
        cnpj_prestador=payload.cnpj_prestador,
        escopo_etapa=(payload.escopo_etapa or payload.observacoes or titulo_final).strip(),
        categoria=payload.categoria or "hidraulica_eletrica",
        regime="empreitada_fechada",
        unidade="sv",
        quantidade=1.0,
        valor_unitario=payload.valor_total,
        valor_contratado=payload.valor_total,
        valor_pago_acumulado=0.0,
        percentual_executado=100 if (payload.status_pagamento or "").lower() == "pago" else 0,
        data_inicio=payload.data_emissao,
        data_previsao_fim=payload.data_emissao,
        status="Concluído" if (payload.status_pagamento or "").lower() == "pago" else "Contratado",
        origem_documento="nfse",
        numero_nfse=payload.numero_nfse,
        chave_acesso_nfse=payload.chave_acesso_nfse.strip() if payload.chave_acesso_nfse else None,
        arquivo_repositorio_path=repo_path,
        arquivo_hash_sha256=payload.arquivo_hash_sha256,
        observacoes=payload.observacoes,
    )
    db.add(srv)
    db.flush()

    if payload.alocacoes:
        crit = payload.criterio_split or ("unico" if len(payload.alocacoes) == 1 else "valor_manual")
        apply_servico_split(db, srv, crit, [a.model_dump() for a in payload.alocacoes])
    elif payload.projeto_id:
        apply_servico_split(db, srv, "unico", [{"projeto_id": payload.projeto_id}])

    if (payload.status_pagamento or "pago").lower() != "nao_gerar":
        pag = PagamentoMaoObra(
            id=f"pag-{novo_id}",
            cliente_id=srv.cliente_id,
            projeto_id=srv.projeto_id,
            servico_mo_id=srv.id,
            prestador_nome=srv.prestador_nome,
            descricao_parcela=f"NFS-e {payload.numero_nfse or 'S/N'} — {srv.prestador_nome}"[:200],
            data_pagamento=payload.data_emissao,
            valor_pago=payload.valor_total,
            forma_pagamento=_map_pag_forma_to_db(payload.forma_pagamento),
            status=_map_pag_status_to_db(payload.status_pagamento),
            numero_nfse=payload.numero_nfse,
            arquivo_comprovante_path=repo_path,
            observacoes=payload.observacoes,
        )
        db.add(pag)
        db.flush()
        recalc_servico_pago_acumulado(db, srv.id)

    db.add(
        RegistroAuditoria(
            usuario_nome="Gestor",
            papel="gestor",
            acao="ingestao_nfse_servico",
            entidade="servico_mao_obra",
            entidade_id=srv.id,
            detalhes={
                "numero_nfse": payload.numero_nfse,
                "valor": payload.valor_total,
                "prestador": srv.prestador_nome,
            },
        )
    )

    db.commit()
    return {
        "status": "sucesso",
        "servico_id": srv.id,
        "alocacoes": serialize_alocacoes_servico(db, srv.id),
        "servico": serialize_servico(db, srv),
    }


@router.post("/clientes/{cliente_id}/orcamentos/scan")
def scan_orcamentos_endpoint(
    cliente_id: str,
    payload: Optional[ScanRepositorioNFsIn] = Body(default=None),
    db: Session = Depends(get_db),
):
    """Indexa documentos da pasta 05_Orçamentos do cliente e cruza com os serviços cadastrados."""
    return scan_orcamentos_cliente(
        db=db,
        cliente_id=cliente_id,
        pasta_path=payload.pasta_path if payload else None,
    )
