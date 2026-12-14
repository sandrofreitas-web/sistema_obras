from datetime import date
from decimal import Decimal
from typing import Any, Dict, List, Optional
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.entities import (
    Compra,
    CreditoAplicacao,
    CreditoFornecedor,
    Fornecedor,
    ItemCompra,
    ItemDevolucao,
    ItemProjeto,
    NfAlocacaoFase,
    ParcelaPagamento,
    Projeto,
    RegistroAuditoria,
)
from app.services.nf_split_service import apply_nf_split, create_parcelas_for_compra


def marcar_item_projeto_status(
    db: Session,
    item_id: str,
    status_item: str,
    motivo: Optional[str] = None,
    substitui_item_id: Optional[str] = None,
) -> ItemProjeto:
    item = db.query(ItemProjeto).filter_by(id=item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item de projeto não encontrado.")

    if status_item not in ("ativo", "devolvido", "substituido"):
        raise HTTPException(status_code=400, detail="status_item inválido.")

    item.status_item = status_item
    if motivo is not None:
        item.motivo_devolucao = motivo
    if substitui_item_id is not None:
        item.substitui_item_id = substitui_item_id
    return item


def registrar_devolucao_compra(
    db: Session,
    compra_id: str,
    valor_devolucao: Optional[float] = None,
    modalidade: str = "credito_loja",  # 'credito_loja' | 'estorno'
    numero_doc_devolucao: Optional[str] = None,
    data_devolucao: Optional[date] = None,
    motivo: Optional[str] = None,
    item_projeto_ids: Optional[List[str]] = None,
    itens: Optional[List[Dict[str, Any]]] = None,
    foto_nf_url: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Registra a devolução total ou parcial (inclusive item a item) de uma compra/NF:
    - Quando `itens` é informado, calcula o crédito proporcional de cada item sobre
      `(qtd_devolvida * preco_unitario_real) - desconto_proporcional` (frete NÃO é devolvido);
    - Atualiza saldo devolvido do `ItemCompra` e retira/ajusta o `ItemProjeto` vinculado na WBS;
    - Cria documento `devolucao_credito` alocado exatamente às fases dos itens devolvidos;
    - Quando `modalidade == 'credito_loja'`, mantém parcelas originais intactas e gera saldo
      em `CreditoFornecedor` para uso como pagamento em novos itens.
    """
    compra = db.query(Compra).filter_by(id=compra_id).with_for_update().first()
    if not compra:
        raise HTTPException(status_code=404, detail="Compra original não encontrada.")

    if (compra.tipo_documento or "compra") == "devolucao_credito":
        raise HTTPException(status_code=400, detail="Não é possível devolver um documento de devolução.")

    valor_orig = round(float(compra.valor_total or 0), 2)
    devs_anteriores = (
        db.query(Compra)
        .filter_by(compra_origem_id=compra.id, tipo_documento="devolucao_credito")
        .all()
    )
    ja_devolvido_nf = round(sum(abs(float(d.valor_total or 0)) for d in devs_anteriores), 2)
    saldo_devolvivel_nf = round(max(0.0, valor_orig - ja_devolvido_nf), 2)
    if saldo_devolvivel_nf <= 0.01:
        raise HTTPException(status_code=400, detail="Esta NF/compra já teve 100% do seu valor devolvido.")

    itens_in = itens or []
    itens_processados: List[Dict[str, Any]] = []
    fase_devolucao_map: Dict[str, float] = {}
    target_item_ids = set(item_projeto_ids or [])
    itens_desativados = 0

    if itens_in:
        all_itens_nf = db.query(ItemCompra).filter_by(compra_id=compra.id).all()
        itens_nf_map = {ic.id: ic for ic in all_itens_nf}
        soma_bruta_nf = sum(
            float(ic.qtd_comprada or 0) * float(ic.preco_unitario_real or 0) for ic in all_itens_nf
        )
        desconto_geral = float(compra.valor_desconto_geral or 0)

        for row in itens_in:
            ic_id = row.get("item_compra_id")
            ic = itens_nf_map.get(ic_id)
            if not ic:
                raise HTTPException(status_code=404, detail=f"Item de compra '{ic_id}' não pertence a esta NF.")

            qtd_total_item = float(ic.qtd_comprada or 0)
            qtd_ja_dev = float(ic.qtd_devolvida or 0)
            qtd_disp = round(max(0.0, qtd_total_item - qtd_ja_dev), 4)
            qtd_dev = round(float(row.get("qtd_devolvida") or 0), 4)
            if qtd_dev <= 0 or qtd_dev > qtd_disp + 0.001:
                raise HTTPException(
                    status_code=400,
                    detail=f"Quantidade solicitada ({qtd_dev}) excede o saldo disponível ({qtd_disp}) para '{ic.descricao_nf or ic.id}'.",
                )
            qtd_dev = min(qtd_dev, qtd_disp)

            v_unit = float(ic.preco_unitario_real or 0)
            bruto_item = round(qtd_dev * v_unit, 2)
            peso = (bruto_item / soma_bruta_nf) if soma_bruta_nf > 0 else 0.0
            desc_prop = round(desconto_geral * peso, 2)

            override = row.get("valor_devolucao_override")
            val_liq_item = (
                round(float(override), 2)
                if override is not None
                else round(max(0.0, bruto_item - desc_prop), 2)
            )
            if val_liq_item <= 0:
                raise HTTPException(
                    status_code=400,
                    detail=f"Valor devolvido inválido para '{ic.descricao_nf or ic.id}'.",
                )

            nova_qtd_dev = round(qtd_ja_dev + qtd_dev, 2)
            novo_val_dev = round(float(ic.valor_devolvido or 0) + val_liq_item, 2)
            ic.qtd_devolvida = Decimal(str(nova_qtd_dev))
            ic.valor_devolvido = Decimal(str(novo_val_dev))
            ic.status_item_compra = (
                "devolvido" if (qtd_total_item - nova_qtd_dev) <= 0.01 else "devolvido_parcial"
            )

            dest_pid = ic.projeto_id or compra.projeto_id
            if dest_pid:
                fase_devolucao_map[dest_pid] = round(
                    fase_devolucao_map.get(dest_pid, 0.0) + val_liq_item, 2
                )

            if row.get("atualizar_wbs", True) and ic.item_projeto_id:
                ip = db.query(ItemProjeto).filter_by(id=ic.item_projeto_id).first()
                if ip:
                    if ic.status_item_compra == "devolvido":
                        ip.status_item = "substituido" if modalidade == "credito_loja" else "devolvido"
                        ip.motivo_devolucao = (
                            motivo
                            or f"Item devolvido ref. {numero_doc_devolucao or compra.numero_nf or compra.id}"
                        )
                        itens_desativados += 1
                    elif qtd_total_item > 0:
                        fator_restante = max(0.0, (qtd_total_item - nova_qtd_dev) / qtd_total_item)
                        if float(ip.qtd_calculada_bruta or 0) > 0:
                            ip.qtd_calculada_bruta = Decimal(
                                str(round(float(ip.qtd_calculada_bruta) * fator_restante, 2))
                            )
                        if float(ip.qtd_necessaria_liquida or 0) > 0:
                            ip.qtd_necessaria_liquida = Decimal(
                                str(round(float(ip.qtd_necessaria_liquida) * fator_restante, 2))
                            )
                        ip.motivo_devolucao = (
                            motivo
                            or f"Devolução parcial de {qtd_dev} {ic.descricao_nf or ''} ref. {numero_doc_devolucao or compra.numero_nf}"
                        )

            itens_processados.append(
                {
                    "item_compra_id": ic.id,
                    "projeto_id": dest_pid,
                    "qtd_devolvida": qtd_dev,
                    "valor_unitario_base": v_unit,
                    "valor_desconto_proporcional": desc_prop,
                    "valor_devolvido_liquido": val_liq_item,
                }
            )

        soma_itens_liq = round(sum(x["valor_devolvido_liquido"] for x in itens_processados), 2)
        val_dev = round(float(valor_devolucao), 2) if valor_devolucao is not None else soma_itens_liq
    else:
        if valor_devolucao is None:
            raise HTTPException(
                status_code=400,
                detail="Informe os itens a devolver ou o valor da devolução.",
            )
        val_dev = round(float(valor_devolucao), 2)

    if val_dev <= 0 or val_dev > saldo_devolvivel_nf + 0.02:
        raise HTTPException(
            status_code=400,
            detail=f"Valor da devolução (R$ {val_dev:.2f}) excede o saldo disponível da NF (R$ {saldo_devolvivel_nf:.2f}).",
        )
    val_dev = min(val_dev, saldo_devolvivel_nf)

    novo_acumulado_nf = round(ja_devolvido_nf + val_dev, 2)
    is_total = abs(novo_acumulado_nf - valor_orig) <= 0.02

    # 1. Atualizar status_fiscal da compra original
    if modalidade == "estorno":
        compra.status_fiscal = "estornada" if is_total else "devolvida_parcial"
    else:
        compra.status_fiscal = "devolvida_credito" if is_total else "devolvida_parcial"

    # 2. Excluir da composição quaisquer ItemProjeto informados explicitamente (ou todos da NF em devolução integral sem itens)
    if not itens_in and not target_item_ids and is_total:
        linked_items = db.query(ItemCompra).filter_by(compra_id=compra.id).all()
        for li in linked_items:
            if li.item_projeto_id:
                target_item_ids.add(li.item_projeto_id)

    for ip_id in target_item_ids:
        ip = db.query(ItemProjeto).filter_by(id=ip_id).first()
        if ip:
            ip.status_item = "substituido" if modalidade == "credito_loja" else "devolvido"
            ip.motivo_devolucao = (
                motivo or f"Devolvido ref. {numero_doc_devolucao or compra.numero_nf or compra.id}"
            )
            itens_desativados += 1

    # 3. Criar documento de devolução neutralizando o realizado da obra (frete e parcelas originais permanecem intactos)
    dt_dev = data_devolucao or date.today()
    dev_doc = Compra(
        cliente_id=compra.cliente_id,
        projeto_macro_id=compra.projeto_macro_id,
        projeto_id=compra.projeto_id,
        fornecedor_id=compra.fornecedor_id,
        numero_nf=numero_doc_devolucao or f"DEV-{compra.numero_nf or compra.id[:8]}",
        tipo_documento="devolucao_credito",
        status_fiscal="ativa",
        compra_origem_id=compra.id,
        data_compra=dt_dev,
        valor_total=Decimal(str(val_dev)),
        forma_pagamento=compra.forma_pagamento,
        quantidade_parcelas=1,
        foto_nf_url=foto_nf_url,
        observacoes=motivo or f"Devolução ({modalidade}) ref. {compra.numero_nf or compra.id}",
    )
    db.add(dev_doc)
    db.flush()

    for iproc in itens_processados:
        db.add(
            ItemDevolucao(
                compra_devolucao_id=dev_doc.id,
                item_compra_id=iproc["item_compra_id"],
                projeto_id=iproc["projeto_id"],
                qtd_devolvida=Decimal(str(iproc["qtd_devolvida"])),
                valor_unitario_base=Decimal(str(iproc["valor_unitario_base"])),
                valor_desconto_proporcional=Decimal(str(iproc["valor_desconto_proporcional"])),
                valor_devolvido_liquido=Decimal(str(iproc["valor_devolvido_liquido"])),
            )
        )

    orig_allocs = db.query(NfAlocacaoFase).filter_by(compra_id=compra.id).all()
    is_split_proporcional = len(orig_allocs) > 1 and any(
        (al.criterio_split in ("percentual", "valor_manual")) for al in orig_allocs
    )

    if is_split_proporcional and orig_allocs:
        # Em NF rateada proporcionalmente (percentual / valor_manual), devolucao_credito espelha sempre o rateio original
        if any(al.criterio_split == "percentual" and float(al.percentual_alocado or 0) > 0 for al in orig_allocs):
            soma_p = sum(float(al.percentual_alocado or 0) for al in orig_allocs)
            allocs_pct = []
            acc_p = 0.0
            for idx, al in enumerate(orig_allocs):
                if idx < len(orig_allocs) - 1:
                    pct = round((float(al.percentual_alocado or 0) / soma_p) * 100.0, 3) if soma_p > 0 else 0.0
                    acc_p += pct
                else:
                    pct = round(100.0 - acc_p, 3)
                allocs_pct.append({"projeto_id": al.projeto_id, "percentual_alocado": pct})
            apply_nf_split(db, dev_doc, "percentual", allocs_pct)
        else:
            soma_v = sum(float(al.valor_alocado or 0) for al in orig_allocs)
            allocs_val = []
            acc_v = 0.0
            for idx, al in enumerate(orig_allocs):
                if idx < len(orig_allocs) - 1:
                    val_p = round((float(al.valor_alocado or 0) / soma_v) * val_dev, 2) if soma_v > 0 else 0.0
                    acc_v += val_p
                else:
                    val_p = round(val_dev - acc_v, 2)
                if val_p > 0:
                    allocs_val.append({"projeto_id": al.projeto_id, "valor_alocado": val_p})
            if allocs_val:
                apply_nf_split(db, dev_doc, "unico" if len(allocs_val) == 1 else "valor_manual", allocs_val)
    elif fase_devolucao_map:
        soma_fases_map = round(sum(fase_devolucao_map.values()), 2)
        if len(fase_devolucao_map) == 1:
            only_pid = next(iter(fase_devolucao_map.keys()))
            apply_nf_split(db, dev_doc, "unico", [{"projeto_id": only_pid}])
        else:
            fases_items = list(fase_devolucao_map.items())
            allocs_payload = []
            acc_val = 0.0
            for idx, (pid, raw_v) in enumerate(fases_items):
                if idx < len(fases_items) - 1:
                    scaled = round((raw_v / soma_fases_map) * val_dev, 2) if soma_fases_map > 0 else 0.0
                    acc_val += scaled
                else:
                    scaled = round(val_dev - acc_val, 2)
                if scaled > 0:
                    allocs_payload.append({"projeto_id": pid, "valor_alocado": scaled})
            if allocs_payload:
                criterio_use = "unico" if len(allocs_payload) == 1 else "valor_manual"
                apply_nf_split(db, dev_doc, criterio_use, allocs_payload)
    elif orig_allocs:
        if len(orig_allocs) == 1:
            apply_nf_split(db, dev_doc, "unico", [{"projeto_id": orig_allocs[0].projeto_id}])
        else:
            apply_nf_split(
                db,
                dev_doc,
                "percentual",
                [
                    {
                        "projeto_id": al.projeto_id,
                        "percentual_alocado": float(al.percentual_alocado or 0),
                    }
                    for al in orig_allocs
                ],
            )
    elif compra.projeto_id:
        apply_nf_split(db, dev_doc, "unico", [{"projeto_id": compra.projeto_id}])

    # 4. Parcelas originais permanecem intactas na modalidade credito_loja (crédito será forma de pagamento na troca).
    # Apenas em 'estorno' financeiro cancelamos parcelas pendentes equivalentes.
    credito_obj: Optional[CreditoFornecedor] = None
    if modalidade == "estorno":
        pendentes = (
            db.query(ParcelaPagamento)
            .filter_by(compra_id=compra.id, status="Pendente")
            .order_by(ParcelaPagamento.numero_parcela.desc())
            .all()
        )
        restante = val_dev
        for p in pendentes:
            if restante <= 0:
                break
            vp = float(p.valor_parcela or 0)
            if vp <= restante + 0.02:
                p.status = "Cancelado"
                restante = round(restante - vp, 2)
    else:
        proj_origem = (
            next(iter(fase_devolucao_map.keys()))
            if fase_devolucao_map
            else (compra.projeto_id or (orig_allocs[0].projeto_id if orig_allocs else None))
        )
        credito_obj = CreditoFornecedor(
            cliente_id=compra.cliente_id,
            fornecedor_id=compra.fornecedor_id,
            projeto_origem_id=proj_origem,
            compra_origem_id=compra.id,
            compra_devolucao_id=dev_doc.id,
            valor_total=Decimal(str(val_dev)),
            valor_utilizado=Decimal("0.00"),
            saldo_disponivel=Decimal(str(val_dev)),
            status="disponivel",
            observacoes=motivo or f"Crédito em loja gerado pela devolução {dev_doc.numero_nf}",
        )
        db.add(credito_obj)
        db.flush()

    db.add(
        RegistroAuditoria(
            usuario_nome="Gestor",
            papel="gestor",
            acao="devolucao_material_credito",
            entidade="compra",
            entidade_id=compra.id,
            detalhes={
                "compra_devolucao_id": dev_doc.id,
                "valor_devolvido": val_dev,
                "modalidade": modalidade,
                "credito_id": credito_obj.id if credito_obj else None,
                "itens_removidos_composicao": itens_desativados,
                "itens_devolvidos": itens_processados,
            },
        )
    )

    return {
        "status": "sucesso",
        "compra_origem_id": compra.id,
        "compra_devolucao_id": dev_doc.id,
        "valor_devolvido": val_dev,
        "acumulado_devolvido_nf": novo_acumulado_nf,
        "status_fiscal_compra": compra.status_fiscal,
        "modalidade": modalidade,
        "credito_id": credito_obj.id if credito_obj else None,
        "itens_removidos_composicao": itens_desativados,
        "itens_devolvidos": itens_processados,
    }


def aplicar_credito_em_compra(
    db: Session,
    credito_id: str,
    compra_destino_id: str,
    valor_aplicado: Optional[float] = None,
) -> Dict[str, Any]:
    """
    Aplica um crédito em loja disponível em uma compra substituta, abatendo o desembolso
    e recalculando as parcelas da compra destino apenas sobre a diferença complementar.
    """
    credito = db.query(CreditoFornecedor).filter_by(id=credito_id).with_for_update().first()
    if not credito:
        raise HTTPException(status_code=404, detail="Crédito de fornecedor não encontrado.")

    compra_dest = db.query(Compra).filter_by(id=compra_destino_id).with_for_update().first()
    if not compra_dest:
        raise HTTPException(status_code=404, detail="Compra substituta de destino não encontrada.")

    saldo_cred = round(float(credito.saldo_disponivel or 0), 2)
    if saldo_cred <= 0:
        raise HTTPException(status_code=400, detail="Este crédito não possui saldo disponível.")

    ja_abatido = round(float(compra_dest.credito_utilizado or 0), 2)
    restante_compra = round(float(compra_dest.valor_total or 0) - ja_abatido, 2)
    if restante_compra <= 0:
        raise HTTPException(status_code=400, detail="A compra destino já foi integralmente coberta por créditos.")

    aplicar = round(float(valor_aplicado), 2) if valor_aplicado is not None else min(saldo_cred, restante_compra)
    if aplicar <= 0 or aplicar > saldo_cred + 0.01 or aplicar > restante_compra + 0.01:
        raise HTTPException(
            status_code=400,
            detail=f"Valor a aplicar (R$ {aplicar:.2f}) excede saldo do crédito (R$ {saldo_cred:.2f}) ou saldo da compra (R$ {restante_compra:.2f}).",
        )
    aplicar = min(aplicar, saldo_cred, restante_compra)

    db.add(
        CreditoAplicacao(
            credito_id=credito.id,
            compra_destino_id=compra_dest.id,
            valor_aplicado=Decimal(str(aplicar)),
            data_aplicacao=compra_dest.data_compra or date.today(),
        )
    )

    novo_utilizado = round(float(credito.valor_utilizado or 0) + aplicar, 2)
    novo_saldo = round(float(credito.valor_total or 0) - novo_utilizado, 2)
    credito.valor_utilizado = Decimal(str(novo_utilizado))
    credito.saldo_disponivel = Decimal(str(max(0.0, novo_saldo)))
    credito.status = "utilizado" if novo_saldo <= 0.01 else "parcial"

    novo_credito_compra = round(ja_abatido + aplicar, 2)
    compra_dest.credito_utilizado = Decimal(str(novo_credito_compra))

    # Recalcular parcelas da compra destino sobre o desembolso complementar
    desembolso_liquido = round(max(0.0, float(compra_dest.valor_total or 0) - novo_credito_compra), 2)
    db.query(ParcelaPagamento).filter_by(compra_id=compra_dest.id).delete()
    if desembolso_liquido > 0:
        create_parcelas_for_compra(
            db=db,
            compra_id=compra_dest.id,
            data_compra=compra_dest.data_compra or date.today(),
            valor_total=desembolso_liquido,
            forma_pagamento=compra_dest.forma_pagamento,
            condicao_pagamento=None,
            quantidade_parcelas=compra_dest.quantidade_parcelas or 1,
        )

    db.add(
        RegistroAuditoria(
            usuario_nome="Gestor",
            papel="gestor",
            acao="aplicacao_credito_substituicao",
            entidade="compra",
            entidade_id=compra_dest.id,
            detalhes={
                "credito_id": credito.id,
                "valor_aplicado": aplicar,
                "desembolso_liquido": desembolso_liquido,
            },
        )
    )

    return {
        "status": "sucesso",
        "credito_id": credito.id,
        "compra_destino_id": compra_dest.id,
        "valor_aplicado": aplicar,
        "saldo_restante_credito": max(0.0, novo_saldo),
        "desembolso_liquido_compra": desembolso_liquido,
    }


def list_creditos_cliente(db: Session, cliente_id: str) -> List[Dict[str, Any]]:
    creditos = (
        db.query(CreditoFornecedor)
        .filter_by(cliente_id=cliente_id)
        .order_by(CreditoFornecedor.criado_em.desc())
        .all()
    )
    out = []
    for cr in creditos:
        forn = db.query(Fornecedor).filter_by(id=cr.fornecedor_id).first()
        comp_orig = db.query(Compra).filter_by(id=cr.compra_origem_id).first() if cr.compra_origem_id else None
        out.append({
            "id": cr.id,
            "cliente_id": cr.cliente_id,
            "fornecedor_id": cr.fornecedor_id,
            "fornecedor_nome": forn.nome if forn else "Fornecedor",
            "projeto_origem_id": cr.projeto_origem_id,
            "compra_origem_id": cr.compra_origem_id,
            "compra_devolucao_id": cr.compra_devolucao_id,
            "numero_nf_origem": comp_orig.numero_nf if comp_orig else None,
            "valor_total": float(cr.valor_total or 0),
            "valor_utilizado": float(cr.valor_utilizado or 0),
            "saldo_disponivel": float(cr.saldo_disponivel or 0),
            "status": cr.status,
            "observacoes": cr.observacoes,
            "criado_em": str(cr.criado_em) if cr.criado_em else None,
        })
    return out
