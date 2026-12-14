from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.entities import (
    Cliente,
    Compra,
    EtapaObra,
    Fornecedor,
    NfAlocacaoFase,
    PagamentoMaoObra,
    ParcelaPagamento,
    Projeto,
    ProjetoMacro,
    ServicoAlocacaoFase,
    ServicoMaoObra,
)
from app.services.devolucao_service import list_creditos_cliente
from app.services.nf_split_service import signed_nf_value
from app.services.orcamento_sync_service import get_conciliacao_fase
from app.services.servico_service import get_projeto_servicos_valores
from app.services.taxonomia_service import get_classes_ordered


def now_sao_paulo() -> datetime:
    """Retorna data/hora atual no fuso America/Sao_Paulo (com fallback -03:00 se tzdata ausente)."""
    try:
        return datetime.now(ZoneInfo("America/Sao_Paulo"))
    except (ZoneInfoNotFoundError, Exception):
        return datetime.now(timezone(timedelta(hours=-3)))


def _weighted_avanco(projetos: List[Projeto], etapas_by_proj: Dict[str, List[EtapaObra]]) -> float:
    """Calcula avanço físico médio ponderado pelo orçamento teto (fallback média simples)."""
    phase_avancos: List[tuple] = []
    for p in projetos:
        etapas = etapas_by_proj.get(p.id, [])
        if etapas:
            pesos = [float(e.peso_percentual or 0) for e in etapas]
            tot_peso = sum(pesos)
            if tot_peso > 0:
                av = sum((e.percentual_concluido or 0) * float(e.peso_percentual or 0) for e in etapas) / tot_peso
            else:
                av = sum((e.percentual_concluido or 0) for e in etapas) / len(etapas)
        else:
            av = 0.0
        phase_avancos.append((av, float(p.orcamento_teto or 0)))

    if not phase_avancos:
        return 0.0
    total_teto = sum(t for _, t in phase_avancos if t > 0)
    if total_teto > 0:
        return round(sum(av * t for av, t in phase_avancos if t > 0) / total_teto, 1)
    return round(sum(av for av, _ in phase_avancos) / len(phase_avancos), 1)


def build_relatorio_executivo(
    db: Session,
    cliente_id: Optional[str] = None,
    projeto_ids: Optional[List[str]] = None,
    visao: str = "executiva",
) -> Dict[str, Any]:
    """
    Constrói o payload canônico único do Relatório Executivo (usado por Dashboard e PDF ReportLab).
    Suporta seleção livre de 1, N ou todas as fases de um mesmo cliente sem trava bloqueante.
    """
    visao_norm = "analitica" if (visao or "").lower().strip() == "analitica" else "executiva"
    pids_clean = [p.strip() for p in (projeto_ids or []) if p and p.strip()]

    if not cliente_id and not pids_clean:
        raise HTTPException(
            status_code=400,
            detail="Informe 'cliente_id' ou ao menos um ID em 'projeto_ids'.",
        )

    if pids_clean:
        # Preservar ordem estável removendo duplicatas
        unique_pids = list(dict.fromkeys(pids_clean))
        projetos_found = db.query(Projeto).filter(Projeto.id.in_(unique_pids)).all()
        proj_map = {p.id: p for p in projetos_found}
        missing = [pid for pid in unique_pids if pid not in proj_map]
        if missing:
            raise HTTPException(status_code=404, detail=f"Fase(s) não encontrada(s): {', '.join(missing)}.")
        projetos_sel = [proj_map[pid] for pid in unique_pids]
        distinct_clientes = {p.cliente_id for p in projetos_sel if p.cliente_id}
        if len(distinct_clientes) > 1:
            raise HTTPException(
                status_code=400,
                detail="Todas as fases selecionadas devem pertencer ao mesmo cliente.",
            )
        if cliente_id and distinct_clientes and cliente_id not in distinct_clientes:
            raise HTTPException(
                status_code=400,
                detail="Uma ou mais fases selecionadas não pertencem ao cliente informado.",
            )
        resolved_cliente_id = cliente_id or (next(iter(distinct_clientes)) if distinct_clientes else None)
    else:
        cliente_obj = db.query(Cliente).filter_by(id=cliente_id).first()
        if not cliente_obj:
            raise HTTPException(status_code=404, detail=f"Cliente '{cliente_id}' não encontrado.")
        projetos_sel = (
            db.query(Projeto)
            .filter_by(cliente_id=cliente_id)
            .order_by(Projeto.codigo_obra.asc().nullslast(), Projeto.id.asc())
            .all()
        )
        if not projetos_sel:
            raise HTTPException(status_code=404, detail="Nenhuma fase encontrada para este cliente.")
        resolved_cliente_id = cliente_id

    cliente_row = db.query(Cliente).filter_by(id=resolved_cliente_id).first() if resolved_cliente_id else None
    selected_pid_set = {p.id for p in projetos_sel}

    macro_ids = {p.projeto_macro_id for p in projetos_sel if p.projeto_macro_id}
    macros_map = {
        m.id: m.nome
        for m in db.query(ProjetoMacro).filter(ProjetoMacro.id.in_(list(macro_ids))).all()
    } if macro_ids else {}
    if len(macro_ids) == 1:
        projeto_macro_nome = macros_map.get(next(iter(macro_ids)), "Obra")
    elif len(macro_ids) > 1:
        projeto_macro_nome = "Múltiplos Projetos Macro"
    else:
        projeto_macro_nome = projetos_sel[0].nome

    etapas_all = (
        db.query(EtapaObra)
        .filter(EtapaObra.projeto_id.in_(list(selected_pid_set)))
        .order_by(EtapaObra.semana_cronograma)
        .all()
    )
    etapas_by_proj: Dict[str, List[EtapaObra]] = {}
    for et in etapas_all:
        etapas_by_proj.setdefault(et.projeto_id, []).append(et)

    fornecedores_map = {f.id: f.nome for f in db.query(Fornecedor).all()}
    classes_ordered = get_classes_ordered(db)
    ordem_classes = [c.nome for c in classes_ordered]

    # Agregar conciliação e serviços por fase
    conc_by_pid: Dict[str, Dict[str, Any]] = {}
    por_fase: List[Dict[str, Any]] = []
    classe_plan_agg: Dict[str, float] = {}
    classe_real_agg: Dict[str, float] = {}
    ajustes_agg = 0.0

    mat_teto_agg = 0.0
    mat_wbs_agg = 0.0
    mat_real_agg = 0.0
    srv_teto_agg = 0.0
    srv_cont_agg = 0.0
    srv_pago_agg = 0.0

    avulsos_pendentes_all: List[Dict[str, Any]] = []
    rateados_all: List[Dict[str, Any]] = []
    wbs_pendentes_qtd = 0
    wbs_pendentes_val = 0.0

    for p in projetos_sel:
        conc = get_conciliacao_fase(db, p.id)
        conc_by_pid[p.id] = conc
        res = conc["resumo"]
        srv_vals = get_projeto_servicos_valores(db, p.id)

        mat_teto_f = float(res["teto_materiais_baseline"] or 0)
        mat_wbs_f = float(res["wbs_total_ativo"] or 0)
        mat_real_f = float(res["realizado_liquido_nf"] or 0)
        srv_teto_f = float(p.orcamento_mao_obra or 0)
        srv_cont_f = float(srv_vals["contratado"] or 0)
        srv_pago_f = float(srv_vals["pago"] or 0)
        srv_saldo_f = round(max(0.0, srv_cont_f - srv_pago_f), 2)

        mat_teto_agg = round(mat_teto_agg + mat_teto_f, 2)
        mat_wbs_agg = round(mat_wbs_agg + mat_wbs_f, 2)
        mat_real_agg = round(mat_real_agg + mat_real_f, 2)
        srv_teto_agg = round(srv_teto_agg + srv_teto_f, 2)
        srv_cont_agg = round(srv_cont_agg + srv_cont_f, 2)
        srv_pago_agg = round(srv_pago_agg + srv_pago_f, 2)

        av_fase = _weighted_avanco([p], etapas_by_proj)
        tot_orc_f = round(mat_teto_f + srv_teto_f, 2)
        tot_comp_f = round(mat_real_f + srv_cont_f, 2)

        por_fase.append({
            "projeto_id": p.id,
            "codigo_obra": p.codigo_obra,
            "nome": p.nome,
            "status": p.status,
            "materiais_orcado_teto": round(mat_teto_f, 2),
            "materiais_wbs_ativo": round(mat_wbs_f, 2),
            "materiais_realizado_liquido": round(mat_real_f, 2),
            "servicos_orcado_teto": round(srv_teto_f, 2),
            "servicos_contratado": round(srv_cont_f, 2),
            "servicos_pago": round(srv_pago_f, 2),
            "servicos_saldo_pagar": srv_saldo_f,
            "total_orcado": tot_orc_f,
            "total_realizado_comprometido": tot_comp_f,
            "saldo": round(tot_orc_f - tot_comp_f, 2),
            "cobertura_vinculo_valor_pct": res["cobertura_vinculo_valor_pct"],
            "avanco_fisico_pct": av_fase,
        })

        for row in conc["por_classe"]:
            cl_nome = row["classe"]
            if cl_nome == "Fretes, Descontos & Ajustes NF":
                ajustes_agg = round(ajustes_agg + float(row["realizado"] or 0), 2)
            else:
                classe_plan_agg[cl_nome] = round(classe_plan_agg.get(cl_nome, 0.0) + float(row["planejado"] or 0), 2)
                classe_real_agg[cl_nome] = round(classe_real_agg.get(cl_nome, 0.0) + float(row["realizado"] or 0), 2)

        for pend in conc["itens_compra_pendentes"]:
            avulsos_pendentes_all.append({**pend, "projeto_id": p.id, "codigo_obra": p.codigo_obra})

        for rat in conc.get("itens_compra_rateados", []):
            rateados_all.append({**rat, "projeto_id": p.id, "codigo_obra": p.codigo_obra})

        for w in conc["itens_wbs"]:
            if w["status_suprimento"] in ("pendente", "parcial") and w["status_item"] not in ("devolvido", "substituido"):
                wbs_pendentes_qtd += 1
                rest = max(0.0, float(w["valor_orcado"] or 0) - float(w["valor_realizado_liquido"] or 0))
                wbs_pendentes_val = round(wbs_pendentes_val + rest, 2)

    all_classes = set(classe_plan_agg.keys()) | set(classe_real_agg.keys())
    sorted_classes = sorted(
        all_classes,
        key=lambda c: (ordem_classes.index(c) if c in ordem_classes else 999, c),
    )
    por_classe: List[Dict[str, Any]] = []
    for cl in sorted_classes:
        plan = round(classe_plan_agg.get(cl, 0.0), 2)
        real = round(classe_real_agg.get(cl, 0.0), 2)
        desv = round(real - plan, 2)
        desv_pct = round((desv / plan) * 100.0, 1) if plan > 0 else (100.0 if real > 0 else 0.0)
        por_classe.append({
            "classe": cl,
            "planejado": plan,
            "realizado": real,
            "desvio": desv,
            "desvio_pct": desv_pct,
            "status": "pendente" if real == 0 and plan > 0 else ("economia" if desv <= 0 else "excedente"),
        })
    if abs(ajustes_agg) >= 0.01:
        por_classe.append({
            "classe": "Fretes, Descontos & Ajustes NF",
            "planejado": 0.0,
            "realizado": ajustes_agg,
            "desvio": ajustes_agg,
            "desvio_pct": 0.0,
            "status": "economia" if ajustes_agg <= 0 else "excedente",
        })

    # Notas fiscais deduplicadas aplicadas ao escopo
    allocs_escopo = (
        db.query(NfAlocacaoFase, Compra)
        .join(Compra, NfAlocacaoFase.compra_id == Compra.id)
        .filter(NfAlocacaoFase.projeto_id.in_(list(selected_pid_set)))
        .order_by(Compra.data_compra.desc(), Compra.numero_nf)
        .all()
    )
    nf_groups: Dict[str, Dict[str, Any]] = {}
    allocated_compra_ids = set()
    all_proj_code = {p.id: (p.codigo_obra or p.nome) for p in projetos_sel}

    for al, comp in allocs_escopo:
        allocated_compra_ids.add(comp.id)
        entry = nf_groups.setdefault(
            comp.id,
            {
                "compra": comp,
                "valor_alocado_escopo": 0.0,
                "fases_escopo": [],
                "criterios": set(),
            },
        )
        entry["valor_alocado_escopo"] = round(
            entry["valor_alocado_escopo"] + signed_nf_value(float(al.valor_alocado or 0), comp.tipo_documento),
            2,
        )
        entry["fases_escopo"].append(all_proj_code.get(al.projeto_id, al.projeto_id))
        if al.criterio_split:
            entry["criterios"].add(al.criterio_split)

    # Fallback legado sem NfAlocacaoFase
    legacy_compras = (
        db.query(Compra)
        .filter(Compra.projeto_id.in_(list(selected_pid_set)))
        .order_by(Compra.data_compra.desc())
        .all()
    )
    legacy_cids = [c.id for c in legacy_compras if c.id not in allocated_compra_ids]
    has_alloc_global = set()
    if legacy_cids:
        has_alloc_global = {
            r[0]
            for r in db.query(NfAlocacaoFase.compra_id)
            .filter(NfAlocacaoFase.compra_id.in_(legacy_cids))
            .distinct()
            .all()
        }
    for comp in legacy_compras:
        if comp.id in allocated_compra_ids or comp.id in has_alloc_global:
            continue
        nf_groups[comp.id] = {
            "compra": comp,
            "valor_alocado_escopo": round(signed_nf_value(float(comp.valor_total or 0), comp.tipo_documento), 2),
            "fases_escopo": [all_proj_code.get(comp.projeto_id, comp.projeto_id or "-")],
            "criterios": {"unico"},
        }

    # Verificar total de alocações globais por NF + parcelas pendentes
    nf_ids_list = list(nf_groups.keys())
    total_alloc_counts: Dict[str, int] = {}
    parcelas_pend_by_nf: Dict[str, float] = {}
    if nf_ids_list:
        for cid, al_id in db.query(NfAlocacaoFase.compra_id, NfAlocacaoFase.id).filter(NfAlocacaoFase.compra_id.in_(nf_ids_list)).all():
            total_alloc_counts[cid] = total_alloc_counts.get(cid, 0) + 1
        for pc in db.query(ParcelaPagamento).filter(ParcelaPagamento.compra_id.in_(nf_ids_list)).all():
            if (pc.status or "").lower().strip() != "pago":
                parcelas_pend_by_nf[pc.compra_id] = round(parcelas_pend_by_nf.get(pc.compra_id, 0.0) + float(pc.valor_parcela or 0), 2)

    notas_fiscais: List[Dict[str, Any]] = []
    parcelas_nf_futuras = 0.0
    for cid, grp in sorted(nf_groups.items(), key=lambda x: str(x[1]["compra"].data_compra), reverse=True):
        comp = grp["compra"]
        val_tot_signed = round(signed_nf_value(float(comp.valor_total or 0), comp.tipo_documento), 2)
        val_escopo = grp["valor_alocado_escopo"]
        is_rateada = total_alloc_counts.get(cid, 1) > 1 or any(c != "unico" for c in grp["criterios"])
        fator_escopo = (abs(val_escopo) / abs(val_tot_signed)) if abs(val_tot_signed) > 0 else 1.0
        fator_escopo = min(1.0, max(0.0, fator_escopo))
        if (comp.tipo_documento or "compra") != "devolucao_credito" and cid in parcelas_pend_by_nf:
            parcelas_nf_futuras = round(parcelas_nf_futuras + round(parcelas_pend_by_nf[cid] * fator_escopo, 2), 2)

        notas_fiscais.append({
            "compra_id": comp.id,
            "data_compra": str(comp.data_compra),
            "fornecedor_nome": fornecedores_map.get(comp.fornecedor_id, "Fornecedor"),
            "numero_nf": comp.numero_nf or comp.id[:12],
            "tipo_documento": comp.tipo_documento or "compra",
            "status_fiscal": comp.status_fiscal or "ativa",
            "forma_pagamento": comp.forma_pagamento,
            "valor_total_nf": val_tot_signed,
            "valor_alocado_escopo": val_escopo,
            "fases_alocadas": list(dict.fromkeys(grp["fases_escopo"])),
            "rateada": is_rateada,
        })

    # Serviços classificados alocados ao escopo
    srv_allocs = (
        db.query(ServicoAlocacaoFase, ServicoMaoObra)
        .join(ServicoMaoObra, ServicoAlocacaoFase.servico_id == ServicoMaoObra.id)
        .filter(ServicoAlocacaoFase.projeto_id.in_(list(selected_pid_set)))
        .all()
    )
    srv_groups: Dict[str, Dict[str, Any]] = {}
    seen_srv_ids = set()
    for al, srv in srv_allocs:
        seen_srv_ids.add(srv.id)
        entry = srv_groups.setdefault(srv.id, {"srv": srv, "contratado_escopo": 0.0, "fases": []})
        entry["contratado_escopo"] = round(entry["contratado_escopo"] + float(al.valor_alocado or 0), 2)
        entry["fases"].append(all_proj_code.get(al.projeto_id, al.projeto_id))

    legacy_srvs = db.query(ServicoMaoObra).filter(ServicoMaoObra.projeto_id.in_(list(selected_pid_set))).all()
    for srv in legacy_srvs:
        if srv.id in seen_srv_ids:
            continue
        if db.query(ServicoAlocacaoFase).filter_by(servico_id=srv.id).first():
            continue
        srv_groups[srv.id] = {
            "srv": srv,
            "contratado_escopo": round(float(srv.valor_contratado or 0), 2),
            "fases": [all_proj_code.get(srv.projeto_id, srv.projeto_id or "-")],
        }

    srv_pags_by_id: Dict[str, List[PagamentoMaoObra]] = {}
    if srv_groups:
        for pg in db.query(PagamentoMaoObra).filter(PagamentoMaoObra.servico_mo_id.in_(list(srv_groups.keys()))).all():
            srv_pags_by_id.setdefault(pg.servico_mo_id, []).append(pg)

    servicos_out: List[Dict[str, Any]] = []
    for sid, sgrp in sorted(srv_groups.items(), key=lambda x: (x[1]["srv"].categoria or "", x[1]["srv"].titulo or "")):
        srv = sgrp["srv"]
        cont_tot = float(srv.valor_contratado or 0)
        cont_esc = sgrp["contratado_escopo"]
        fator_s = min(1.0, (cont_esc / cont_tot)) if cont_tot > 0 else 1.0
        pags_s = srv_pags_by_id.get(sid, [])
        if pags_s:
            pago_esc = round(
                sum(float(pg.valor_pago or 0) * fator_s for pg in pags_s if (pg.status or "").lower().strip() == "pago"),
                2,
            )
        else:
            pago_esc = round(float(srv.valor_pago_acumulado or 0) * fator_s, 2)
        saldo_esc = round(max(0.0, cont_esc - pago_esc), 2)
        servicos_out.append({
            "servico_id": srv.id,
            "codigo_servico": srv.codigo_servico,
            "categoria": srv.categoria or "empreitada_global",
            "titulo": srv.titulo or srv.escopo_etapa,
            "prestador_nome": srv.prestador_nome,
            "fases_alocadas": list(dict.fromkeys(sgrp["fases"])),
            "contratado_escopo": round(cont_esc, 2),
            "pago_escopo": pago_esc,
            "saldo_escopo": saldo_esc,
            "percentual_executado": int(srv.percentual_executado or 0),
            "status": srv.status or "Em Andamento",
        })

    srv_saldo_agg = round(max(0.0, srv_cont_agg - srv_pago_agg), 2)
    total_orcado_global = round(mat_teto_agg + srv_teto_agg, 2)
    total_realizado_comprometido = round(mat_real_agg + srv_cont_agg, 2)
    saldo_global = round(total_orcado_global - total_realizado_comprometido, 2)
    desvio_pct = (
        round(((total_realizado_comprometido - total_orcado_global) / total_orcado_global) * 100.0, 1)
        if total_orcado_global > 0
        else 0.0
    )
    avanco_medio = _weighted_avanco(projetos_sel, etapas_by_proj)

    creditos_ativos = (
        [c for c in list_creditos_cliente(db, resolved_cliente_id) if float(c.get("saldo_disponivel") or 0) > 0.01]
        if resolved_cliente_id
        else []
    )
    valor_avulsos_pend = round(sum(float(x.get("valor_liquido") or 0) for x in avulsos_pendentes_all), 2)
    valor_rateados = round(sum(float(x.get("valor_liquido") or 0) for x in rateados_all), 2)

    status_relatorio = (
        "PARCIAL"
        if (len(avulsos_pendentes_all) > 0 or wbs_pendentes_qtd > 0 or srv_saldo_agg > 0.01)
        else "FECHAMENTO"
    )

    resp_tecnicos = list(dict.fromkeys((p.responsavel_tecnico or "").strip() for p in projetos_sel if (p.responsavel_tecnico or "").strip()))
    bdi_info = [
        {"projeto_id": p.id, "codigo_obra": p.codigo_obra, "contingencia_percent": float(p.contingencia_percent or 0)}
        for p in projetos_sel
    ]

    detalhamento_analitico: Optional[Dict[str, Any]] = None
    if visao_norm == "analitica":
        wbs_analitico: List[Dict[str, Any]] = []
        nf_itens_analitico: List[Dict[str, Any]] = []
        for p in projetos_sel:
            conc = conc_by_pid[p.id]
            for it in conc["itens_wbs"]:
                wbs_analitico.append({
                    "projeto_id": p.id,
                    "codigo_obra": p.codigo_obra or p.nome,
                    "ambiente_nome": it["ambiente_nome"],
                    "material_nome": it["material_nome"],
                    "classe": it["classe"],
                    "qtd_orcada": it["qtd_orcada"],
                    "unidade": it["unidade"],
                    "valor_orcado": it["valor_orcado"],
                    "valor_realizado_liquido": it["valor_realizado_liquido"],
                    "desvio_valor": it["desvio_valor"],
                    "status_suprimento": it["status_suprimento"],
                })
                for cv in it.get("compras_vinculadas", []):
                    nf_itens_analitico.append({
                        "projeto_id": p.id,
                        "codigo_obra": p.codigo_obra or p.nome,
                        "numero_nf": cv["numero_nf"],
                        "data_compra": cv["data_compra"],
                        "fornecedor_nome": cv["fornecedor_nome"],
                        "descricao_nf": cv["descricao_nf"],
                        "qtd_liquida": cv["qtd_liquida"],
                        "valor_liquido": cv["valor_liquido"],
                        "vinculo_wbs": it["material_nome"],
                        "classe": cv.get("classe_classificacao") or it["classe"],
                    })
            for pend in conc["itens_compra_pendentes"]:
                nf_itens_analitico.append({
                    "projeto_id": p.id,
                    "codigo_obra": p.codigo_obra or p.nome,
                    "numero_nf": pend["numero_nf"],
                    "data_compra": pend["data_compra"],
                    "fornecedor_nome": pend["fornecedor_nome"],
                    "descricao_nf": pend["descricao_nf"],
                    "qtd_liquida": pend["qtd_liquida"],
                    "valor_liquido": pend["valor_liquido"],
                    "vinculo_wbs": "Sem vínculo WBS (Avulso)",
                    "classe": pend["classe_sugerida"],
                })
            for rat in conc.get("itens_compra_rateados", []):
                nf_itens_analitico.append({
                    "projeto_id": p.id,
                    "codigo_obra": p.codigo_obra or p.nome,
                    "numero_nf": rat["numero_nf"],
                    "data_compra": rat["data_compra"],
                    "fornecedor_nome": rat["fornecedor_nome"],
                    "descricao_nf": rat["descricao_nf"],
                    "qtd_liquida": rat["qtd_liquida"],
                    "valor_liquido": rat["valor_liquido"],
                    "vinculo_wbs": f"Rateio multi-fase ({round(rat['fator_rateio'] * 100, 1)}%)",
                    "classe": rat["classe_classificacao"],
                })

        detalhamento_analitico = {
            "itens_wbs": wbs_analitico,
            "itens_nf": nf_itens_analitico,
        }

    return {
        "cabecalho": {
            "cliente_id": resolved_cliente_id,
            "cliente_nome": cliente_row.nome if cliente_row else "Cliente",
            "projeto_macro": projeto_macro_nome,
            "fases_selecionadas": [
                {"id": p.id, "codigo_obra": p.codigo_obra, "nome": p.nome, "status": p.status}
                for p in projetos_sel
            ],
            "gerado_em": now_sao_paulo().isoformat(),
            "visao": visao_norm,
            "status_relatorio": status_relatorio,
            "responsavel_tecnico": ", ".join(resp_tecnicos) if resp_tecnicos else "Não informado",
            "contingencia_percent_info": bdi_info,
        },
        "sumario_executivo": {
            "materiais_orcado_teto": mat_teto_agg,
            "materiais_wbs_ativo": mat_wbs_agg,
            "materiais_realizado_liquido": mat_real_agg,
            "servicos_orcado_teto": srv_teto_agg,
            "servicos_contratado": srv_cont_agg,
            "servicos_pago": srv_pago_agg,
            "servicos_saldo_pagar": srv_saldo_agg,
            "total_orcado_global": total_orcado_global,
            "total_realizado_comprometido": total_realizado_comprometido,
            "saldo_global": saldo_global,
            "desvio_pct": desvio_pct,
            "avanco_fisico_medio": avanco_medio,
        },
        "por_fase": por_fase,
        "por_classe": por_classe,
        "notas_fiscais": notas_fiscais,
        "servicos": servicos_out,
        "pendencias_e_ressalvas": {
            "itens_avulsos_sem_wbs": {
                "count": len(avulsos_pendentes_all),
                "valor_total": valor_avulsos_pend,
                "itens": avulsos_pendentes_all,
            },
            "itens_rateados_proporcionais": {
                "count": len(rateados_all),
                "valor_total": valor_rateados,
                "nota": "Rateio percentual/valor multi-fase (vínculo WBS unitário não aplicável).",
            },
            "creditos_loja_cliente": {
                "escopo_cliente": True,
                "saldo_total": round(sum(float(c["saldo_disponivel"] or 0) for c in creditos_ativos), 2),
                "creditos": creditos_ativos,
            },
            "itens_wbs_pendentes": {
                "count": wbs_pendentes_qtd,
                "valor_previsto_pendente": wbs_pendentes_val,
            },
            "parcelas_futuras_comprometidas": {
                "parcelas_nf_pendentes": parcelas_nf_futuras,
                "servicos_saldo_pagar": srv_saldo_agg,
                "total": round(parcelas_nf_futuras + srv_saldo_agg, 2),
            },
        },
        "detalhamento_analitico": detalhamento_analitico,
    }
