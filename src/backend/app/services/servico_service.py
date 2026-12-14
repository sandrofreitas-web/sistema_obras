import hashlib
import os
import unicodedata
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.entities import (
    Cliente,
    PagamentoMaoObra,
    Projeto,
    RegistroAuditoria,
    ServicoAlocacaoFase,
    ServicoMaoObra,
)
from app.services.nf_split_service import compute_sha256_bytes, validate_same_client_projects

SUPPORTED_ORCAMENTO_EXTENSIONS = {".pdf", ".md", ".txt", ".xlsx", ".csv"}


def normalize_nfc(text: Optional[str]) -> str:
    if not text:
        return ""
    return unicodedata.normalize("NFC", text)


def normalize_ascii_lower(text: Optional[str]) -> str:
    if not text:
        return ""
    nfkd = unicodedata.normalize("NFKD", text)
    return "".join(c for c in nfkd if not unicodedata.combining(c)).lower().strip()


def recalc_servico_pago_acumulado(db: Session, servico_id: str) -> float:
    """Recalcula e persiste `valor_pago_acumulado` somando os pagamentos com status Pago."""
    srv = db.query(ServicoMaoObra).filter_by(id=servico_id).first()
    if not srv:
        return 0.0
    pags = db.query(PagamentoMaoObra).filter_by(servico_mo_id=servico_id).all()
    total_pago = round(
        sum(float(p.valor_pago or 0) for p in pags if (p.status or "").lower().strip() == "pago"),
        2,
    )
    srv.valor_pago_acumulado = total_pago
    srv.atualizado_em = datetime.utcnow()
    return total_pago


def serialize_alocacoes_servico(db: Session, servico_id: str) -> List[Dict[str, Any]]:
    rows = (
        db.query(ServicoAlocacaoFase, Projeto)
        .join(Projeto, ServicoAlocacaoFase.projeto_id == Projeto.id)
        .filter(ServicoAlocacaoFase.servico_id == servico_id)
        .order_by(Projeto.codigo_obra, Projeto.nome)
        .all()
    )
    return [
        {
            "id": al.id,
            "servico_id": al.servico_id,
            "projeto_id": al.projeto_id,
            "projeto_nome": proj.nome,
            "codigo_obra": proj.codigo_obra,
            "ambiente_id": al.ambiente_id,
            "etapa_id": al.etapa_id,
            "criterio_split": al.criterio_split,
            "percentual_alocado": float(al.percentual_alocado or 0),
            "valor_alocado": float(al.valor_alocado or 0),
            "observacoes": al.observacoes,
        }
        for al, proj in rows
    ]


def apply_servico_split(
    db: Session,
    servico: ServicoMaoObra,
    criterio_split: str,
    alocacoes_in: List[Dict[str, Any]],
) -> List[ServicoAlocacaoFase]:
    """
    Aplica ou atualiza o rateio (split) de um Serviço / NFS-e entre uma ou mais fases do mesmo cliente,
    garantindo a invariante SUM(valor_alocado) == servico.valor_contratado.
    """
    total_srv = round(float(servico.valor_contratado or 0), 2)
    criterio = (criterio_split or "valor_manual").strip()

    normalized_allocs: List[Dict[str, Any]] = []

    if criterio == "unico":
        if not alocacoes_in or not alocacoes_in[0].get("projeto_id"):
            raise HTTPException(status_code=400, detail="Informe a fase/obra de destino.")
        normalized_allocs = [
            {
                "projeto_id": alocacoes_in[0]["projeto_id"],
                "ambiente_id": alocacoes_in[0].get("ambiente_id") or servico.ambiente_id,
                "etapa_id": alocacoes_in[0].get("etapa_id") or servico.etapa_id,
                "percentual_alocado": 100.0,
                "valor_alocado": total_srv,
                "observacoes": alocacoes_in[0].get("observacoes") or "Alocação integral (100%)",
            }
        ]
    elif criterio == "percentual":
        if not alocacoes_in:
            raise HTTPException(status_code=400, detail="Informe as alocações percentuais.")
        soma_pct = sum(float(a.get("percentual_alocado") or 0) for a in alocacoes_in)
        if abs(soma_pct - 100.0) > 0.1:
            raise HTTPException(
                status_code=400,
                detail=f"A soma dos percentuais deve ser 100% (atual: {soma_pct:.2f}%).",
            )

        acumulado = 0.0
        for idx, a in enumerate(alocacoes_in):
            pct = float(a.get("percentual_alocado") or 0)
            if pct <= 0:
                raise HTTPException(status_code=400, detail="Percentual alocado deve ser maior que zero.")
            if idx < len(alocacoes_in) - 1:
                val = round(total_srv * (pct / 100.0), 2)
                acumulado += val
            else:
                val = round(total_srv - acumulado, 2)
            normalized_allocs.append(
                {
                    "projeto_id": a["projeto_id"],
                    "ambiente_id": a.get("ambiente_id"),
                    "etapa_id": a.get("etapa_id"),
                    "percentual_alocado": round(pct, 3),
                    "valor_alocado": val,
                    "observacoes": a.get("observacoes"),
                }
            )
    else:  # valor_manual
        criterio = "valor_manual"
        if not alocacoes_in:
            raise HTTPException(status_code=400, detail="Informe os valores alocados por fase.")
        soma_val = round(sum(float(a.get("valor_alocado") or 0) for a in alocacoes_in), 2)
        if abs(soma_val - total_srv) > 0.02:
            raise HTTPException(
                status_code=400,
                detail=f"Soma dos valores alocados (R$ {soma_val:.2f}) diverge do valor contratado do serviço (R$ {total_srv:.2f}).",
            )

        acumulado = 0.0
        for idx, a in enumerate(alocacoes_in):
            val_raw = float(a.get("valor_alocado") or 0)
            if val_raw <= 0:
                raise HTTPException(status_code=400, detail="Valor alocado deve ser maior que zero.")
            if idx < len(alocacoes_in) - 1:
                val = round(val_raw, 2)
                acumulado += val
            else:
                val = round(total_srv - acumulado, 2)
            pct = round((val / total_srv) * 100.0, 3) if total_srv > 0 else 0.0
            normalized_allocs.append(
                {
                    "projeto_id": a["projeto_id"],
                    "ambiente_id": a.get("ambiente_id"),
                    "etapa_id": a.get("etapa_id"),
                    "percentual_alocado": pct,
                    "valor_alocado": val,
                    "observacoes": a.get("observacoes"),
                }
            )

    # Deduplica caso o chamador envie o mesmo projeto_id mais de uma vez
    merged_by_proj: Dict[str, Dict[str, Any]] = {}
    for item in normalized_allocs:
        pid = item["projeto_id"]
        if pid in merged_by_proj:
            merged_by_proj[pid]["valor_alocado"] = round(
                merged_by_proj[pid]["valor_alocado"] + item["valor_alocado"], 2
            )
            merged_by_proj[pid]["percentual_alocado"] = round(
                merged_by_proj[pid]["percentual_alocado"] + item["percentual_alocado"], 3
            )
        else:
            merged_by_proj[pid] = dict(item)
    normalized_allocs = list(merged_by_proj.values())

    resolved_cliente_id = validate_same_client_projects(
        db, servico.cliente_id, [a["projeto_id"] for a in normalized_allocs]
    )
    if resolved_cliente_id and not servico.cliente_id:
        servico.cliente_id = resolved_cliente_id

    if len(normalized_allocs) == 1:
        servico.projeto_id = normalized_allocs[0]["projeto_id"]
        proj_unico = db.query(Projeto).filter_by(id=servico.projeto_id).first()
        if proj_unico and proj_unico.projeto_macro_id:
            servico.projeto_macro_id = proj_unico.projeto_macro_id
    else:
        servico.projeto_id = None

    servico.atualizado_em = datetime.utcnow()

    db.query(ServicoAlocacaoFase).filter_by(servico_id=servico.id).delete()
    db.flush()

    novas_alocacoes: List[ServicoAlocacaoFase] = []
    for item in normalized_allocs:
        nova = ServicoAlocacaoFase(
            servico_id=servico.id,
            projeto_id=item["projeto_id"],
            ambiente_id=item.get("ambiente_id"),
            etapa_id=item.get("etapa_id"),
            criterio_split=criterio if len(normalized_allocs) > 1 else "unico",
            percentual_alocado=item["percentual_alocado"],
            valor_alocado=item["valor_alocado"],
            observacoes=item.get("observacoes"),
        )
        db.add(nova)
        db.flush()
        novas_alocacoes.append(nova)

    db.add(
        RegistroAuditoria(
            usuario_nome="Gestor",
            papel="gestor",
            acao="split_servico_fases",
            entidade="servico_mao_obra",
            entidade_id=servico.id,
            detalhes={
                "titulo": servico.titulo or servico.escopo_etapa,
                "valor_contratado": total_srv,
                "criterio": criterio,
                "alocacoes": [
                    {"projeto_id": a.projeto_id, "valor_alocado": float(a.valor_alocado)}
                    for a in novas_alocacoes
                ],
            },
        )
    )

    return novas_alocacoes


def get_projeto_servicos_valores(db: Session, projeto_id: str) -> Dict[str, float]:
    """
    Calcula os totais de serviços (contratado, pago, programado e medido) alocados a uma fase/obra,
    respeitando os rateios em `servico_alocacao_fase` (com fallback legado de `servico_mao_obra.projeto_id`).
    """
    allocs = (
        db.query(ServicoAlocacaoFase, ServicoMaoObra)
        .join(ServicoMaoObra, ServicoAlocacaoFase.servico_id == ServicoMaoObra.id)
        .filter(ServicoAlocacaoFase.projeto_id == projeto_id)
        .all()
    )

    seen_ids = set()
    contratado = 0.0
    pago = 0.0
    programado = 0.0
    medido = 0.0

    def _accumulate(srv: ServicoMaoObra, val_aloc: float, fator: float) -> None:
        nonlocal contratado, pago, programado, medido
        if (srv.status or "").lower().strip() == "cancelado":
            return
        contratado += val_aloc
        pct_exec = float(srv.percentual_executado or 0)
        medido += val_aloc * (pct_exec / 100.0)

        pags = db.query(PagamentoMaoObra).filter_by(servico_mo_id=srv.id).all()
        if pags:
            for p in pags:
                v_rateado = float(p.valor_pago or 0) * fator
                if (p.status or "").lower().strip() == "pago":
                    pago += v_rateado
                else:
                    programado += v_rateado
        else:
            pago += float(srv.valor_pago_acumulado or 0) * fator

    for al, srv in allocs:
        seen_ids.add(srv.id)
        total_srv = float(srv.valor_contratado or 0)
        val_aloc = float(al.valor_alocado or 0)
        fator = (val_aloc / total_srv) if total_srv > 0 else 1.0
        _accumulate(srv, val_aloc, fator)

    legacy = db.query(ServicoMaoObra).filter_by(projeto_id=projeto_id).all()
    for srv in legacy:
        if srv.id not in seen_ids:
            has_any = db.query(ServicoAlocacaoFase).filter_by(servico_id=srv.id).first()
            if not has_any:
                _accumulate(srv, float(srv.valor_contratado or 0), 1.0)

    return {
        "contratado": round(contratado, 2),
        "pago": round(pago, 2),
        "programado": round(programado, 2),
        "medido": round(medido, 2),
    }


def map_status_db_to_ui(status: Optional[str]) -> str:
    s = (status or "").lower().strip()
    if s in ("cotacao", "em cotação", "em cotacao"):
        return "cotacao"
    if s in ("contratado", "a iniciar"):
        return "contratado"
    if s in ("em_execucao", "em execução", "em execucao", "em andamento"):
        return "em_execucao"
    if s in ("medido",):
        return "medido"
    if s in ("concluido", "concluído", "concluida", "concluída"):
        return "concluido"
    if s in ("pausado", "pausada"):
        return "pausado"
    if s in ("cancelado", "cancelada"):
        return "cancelado"
    return "contratado"


def map_status_ui_to_db(status: Optional[str]) -> str:
    s = (status or "").lower().strip()
    mapping = {
        "cotacao": "Em Cotação",
        "contratado": "Contratado",
        "em_execucao": "Em Execução",
        "medido": "Medido",
        "concluido": "Concluído",
        "pausado": "Pausado",
        "cancelado": "Cancelado",
    }
    if s in mapping:
        return mapping[s]
    return status or "Contratado"


def serialize_pagamento(
    p: PagamentoMaoObra,
    fator_rateio: float = 1.0,
) -> Dict[str, Any]:
    val_integral = round(float(p.valor_pago or 0), 2)
    val_rateado = round(val_integral * fator_rateio, 2)
    forma_raw = (p.forma_pagamento or "pix").lower()
    if "pix" in forma_raw:
        forma_ui = "pix"
    elif "transfer" in forma_raw:
        forma_ui = "transferencia"
    elif "boleto" in forma_raw:
        forma_ui = "boleto"
    elif "debito" in forma_raw or "débito" in forma_raw:
        forma_ui = "cartao_debito"
    elif "credito" in forma_raw or "crédito" in forma_raw or "cart" in forma_raw:
        forma_ui = "cartao_credito"
    else:
        forma_ui = "dinheiro"

    st_raw = (p.status or "Pago").lower().strip()
    if st_raw == "pago":
        st_ui = "pago"
    elif st_raw == "programado":
        st_ui = "programado"
    else:
        st_ui = "pendente"

    return {
        "id": p.id,
        "servico_id": p.servico_mo_id,
        "servico_mo_id": p.servico_mo_id,
        "cliente_id": p.cliente_id,
        "projeto_id": p.projeto_id,
        "prestador_nome": p.prestador_nome,
        "descricao_parcela": p.descricao_parcela or p.observacoes or "Pagamento de Serviço",
        "data_pagamento": str(p.data_pagamento),
        "valor": val_rateado,
        "valor_pago": val_rateado,
        "valor_integral": val_integral,
        "fator_rateio": round(fator_rateio, 6),
        "forma_pagamento": forma_ui,
        "forma_pagamento_label": p.forma_pagamento or "Pix",
        "status": st_ui,
        "status_label": p.status or "Pago",
        "numero_nfse": p.numero_nfse,
        "arquivo_comprovante_path": p.arquivo_comprovante_path,
        "observacoes": p.observacoes,
    }


def serialize_servico(
    db: Session,
    srv: ServicoMaoObra,
    projeto_id_filter: Optional[str] = None,
) -> Dict[str, Any]:
    alocacoes = serialize_alocacoes_servico(db, srv.id)
    total_contratado = round(float(srv.valor_contratado or 0), 2)

    fator_rateio = 1.0
    valor_alocado = total_contratado
    percentual_alocado = 100.0 if len(alocacoes) <= 1 else None

    if projeto_id_filter:
        matched_al = next((a for a in alocacoes if a["projeto_id"] == projeto_id_filter), None)
        if matched_al:
            valor_alocado = round(float(matched_al["valor_alocado"]), 2)
            percentual_alocado = float(matched_al["percentual_alocado"])
            fator_rateio = (valor_alocado / total_contratado) if total_contratado > 0 else 1.0
    elif len(alocacoes) == 1:
        percentual_alocado = float(alocacoes[0]["percentual_alocado"])

    pags_db = (
        db.query(PagamentoMaoObra)
        .filter_by(servico_mo_id=srv.id)
        .order_by(PagamentoMaoObra.data_pagamento)
        .all()
    )
    pags_out = [serialize_pagamento(p, fator_rateio=fator_rateio) for p in pags_db]

    if pags_out:
        valor_pago = round(sum(p["valor"] for p in pags_out if p["status"] == "pago"), 2)
        valor_programado = round(sum(p["valor"] for p in pags_out if p["status"] != "pago"), 2)
    else:
        valor_pago = round(float(srv.valor_pago_acumulado or 0) * fator_rateio, 2)
        valor_programado = 0.0

    pct_exec = max(0, min(100, int(srv.percentual_executado or 0)))
    valor_medido = round(valor_alocado * (pct_exec / 100.0), 2)
    saldo_restante = round(max(0.0, valor_alocado - valor_pago), 2)

    return {
        "id": srv.id,
        "cliente_id": srv.cliente_id,
        "projeto_macro_id": srv.projeto_macro_id,
        "projeto_id": srv.projeto_id,
        "codigo_servico": srv.codigo_servico,
        "titulo": srv.titulo or srv.escopo_etapa[:120],
        "escopo_etapa": srv.escopo_etapa,
        "escopo_detalhado": srv.escopo_etapa,
        "categoria": srv.categoria or "empreitada_global",
        "regime": srv.regime or "empreitada_fechada",
        "prestador_nome": srv.prestador_nome,
        "prestador_contato": srv.prestador_contato,
        "cnpj_prestador": srv.cnpj_prestador,
        "etapa_id": srv.etapa_id,
        "ambiente_id": srv.ambiente_id,
        "unidade": srv.unidade or "vb",
        "quantidade": float(srv.quantidade or 1),
        "valor_unitario": float(srv.valor_unitario or total_contratado),
        "valor_contratado": valor_alocado,
        "valor_contratado_total": total_contratado,
        "valor_alocado": valor_alocado,
        "percentual_alocado": percentual_alocado,
        "fator_rateio": round(fator_rateio, 6),
        "is_split": len(alocacoes) > 1,
        "alocacoes": alocacoes,
        "valor_pago": valor_pago,
        "valor_pago_acumulado": round(float(srv.valor_pago_acumulado or 0), 2),
        "valor_programado": valor_programado,
        "saldo_restante": saldo_restante,
        "valor_medido": valor_medido,
        "percentual_executado": pct_exec,
        "data_inicio": str(srv.data_inicio) if srv.data_inicio else None,
        "data_previsao_fim": str(srv.data_previsao_fim) if srv.data_previsao_fim else None,
        "status": map_status_db_to_ui(srv.status),
        "status_label": srv.status,
        "origem_documento": srv.origem_documento or "orcamento",
        "numero_nfse": srv.numero_nfse,
        "chave_acesso_nfse": srv.chave_acesso_nfse,
        "arquivo_repositorio_path": srv.arquivo_repositorio_path,
        "arquivo_hash_sha256": srv.arquivo_hash_sha256,
        "observacoes": srv.observacoes,
        "pagamentos": pags_out,
    }


def scan_orcamentos_cliente(
    db: Session,
    cliente_id: str,
    pasta_path: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Varre a pasta `05_Orçamentos` do cliente, calcula SHA-256 e cruza com os contratos em `servico_mao_obra`.
    """
    cliente = db.query(Cliente).filter_by(id=cliente_id).first()
    if not cliente:
        raise HTTPException(status_code=404, detail="Cliente não encontrado")

    resolved_parents = Path(__file__).resolve().parents
    candidate_dirs: List[Path] = []
    if pasta_path:
        candidate_dirs.append(Path(pasta_path))
    else:
        candidate_dirs.extend(
            [
                Path("/clientes/icenv_2026/01_Projetos_e_Especificacoes/05_Orçamentos"),
            ]
            + (
                [resolved_parents[4] / "clientes/icenv_2026/01_Projetos_e_Especificacoes/05_Orçamentos"]
                if len(resolved_parents) > 4
                else []
            )
        )

    target_dir = next((d for d in candidate_dirs if d.exists() and d.is_dir()), None)
    if not target_dir:
        return {
            "cliente_id": cliente_id,
            "pasta_verificada": str(pasta_path or candidate_dirs[0]),
            "pasta_acessivel": False,
            "mensagem": "Pasta 05_Orçamentos não encontrada no ambiente do servidor.",
            "arquivos": [],
            "resumo": {"total_arquivos": 0, "vinculados": 0, "pendentes": 0},
        }

    servicos_cli = (
        db.query(ServicoMaoObra)
        .filter((ServicoMaoObra.cliente_id == cliente_id) | (ServicoMaoObra.cliente_id.is_(None)))
        .all()
    )

    arquivos_out: List[Dict[str, Any]] = []
    for entry in sorted(target_dir.iterdir(), key=lambda p: p.name.lower()):
        if not entry.is_file() or entry.suffix.lower() not in SUPPORTED_ORCAMENTO_EXTENSIONS:
            continue
        raw_bytes = entry.read_bytes()
        sha256 = compute_sha256_bytes(raw_bytes)
        entry_nfc = normalize_nfc(entry.name).lower()
        entry_ascii = normalize_ascii_lower(entry.name)

        matched_servicos: List[Dict[str, Any]] = []
        for s in servicos_cli:
            path_base = normalize_nfc(os.path.basename(s.arquivo_repositorio_path or "")).lower()
            path_ascii = normalize_ascii_lower(os.path.basename(s.arquivo_repositorio_path or ""))
            if (
                (s.arquivo_hash_sha256 and s.arquivo_hash_sha256 == sha256)
                or (path_base and path_base == entry_nfc)
                or (path_ascii and path_ascii == entry_ascii)
            ):
                matched_servicos.append(
                    {
                        "id": s.id,
                        "codigo_servico": s.codigo_servico,
                        "titulo": s.titulo or s.escopo_etapa[:80],
                        "prestador_nome": s.prestador_nome,
                        "valor_contratado": float(s.valor_contratado or 0),
                    }
                )

        arquivos_out.append(
            {
                "nome_arquivo": normalize_nfc(entry.name),
                "caminho": f"05_Orçamentos/{normalize_nfc(entry.name)}",
                "tamanho_bytes": len(raw_bytes),
                "extensao": entry.suffix.lower(),
                "sha256": sha256,
                "status_vinculo": "vinculado" if matched_servicos else "pendente",
                "servicos_vinculados": matched_servicos,
            }
        )

    return {
        "cliente_id": cliente_id,
        "pasta_verificada": str(target_dir),
        "pasta_acessivel": True,
        "arquivos": arquivos_out,
        "resumo": {
            "total_arquivos": len(arquivos_out),
            "vinculados": sum(1 for a in arquivos_out if a["status_vinculo"] == "vinculado"),
            "pendentes": sum(1 for a in arquivos_out if a["status_vinculo"] == "pendente"),
        },
    }
