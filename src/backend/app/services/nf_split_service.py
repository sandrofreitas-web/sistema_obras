import calendar
import hashlib
import os
import unicodedata
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.entities import (
    Cenario,
    Cliente,
    Compra,
    Fornecedor,
    ItemCompra,
    ItemProjeto,
    NfAlocacaoFase,
    ParcelaPagamento,
    Projeto,
    RegistroAuditoria,
    ServicoMaoObra,
)

SUPPORTED_NF_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png", ".webp", ".xml"}


def add_months(source_date: date, months: int) -> date:
    month = source_date.month - 1 + months
    year = source_date.year + month // 12
    month = month % 12 + 1
    day = min(source_date.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def resolve_condicao_pagamento(
    forma_pagamento: str, condicao_pagamento: Optional[str], quantidade_parcelas: int
) -> Tuple[str, int]:
    qtd = max(1, int(quantidade_parcelas or 1))
    if condicao_pagamento in ("a_vista", "parcelado"):
        cond = condicao_pagamento
    elif qtd > 1 or (forma_pagamento or "").lower() in ("cartao_credito", "cartao credito", "boleto"):
        cond = "parcelado"
    else:
        cond = "a_vista"
    return cond, (1 if cond == "a_vista" else qtd)


def create_parcelas_for_compra(
    db: Session,
    compra_id: str,
    data_compra: date,
    valor_total: float,
    forma_pagamento: str,
    condicao_pagamento: Optional[str],
    quantidade_parcelas: int,
) -> None:
    cond, num_parcelas = resolve_condicao_pagamento(
        forma_pagamento, condicao_pagamento, quantidade_parcelas
    )
    if cond == "a_vista":
        db.add(
            ParcelaPagamento(
                compra_id=compra_id,
                numero_parcela=1,
                data_vencimento=data_compra,
                valor_parcela=round(valor_total, 2),
                data_pagamento_efetivo=data_compra,
                status="Pago",
            )
        )
        return

    valor_parcela = round(valor_total / num_parcelas, 2)
    for i in range(1, num_parcelas + 1):
        vencimento = add_months(data_compra, i)
        val = (
            valor_parcela
            if i < num_parcelas
            else round(valor_total - (valor_parcela * (num_parcelas - 1)), 2)
        )
        db.add(
            ParcelaPagamento(
                compra_id=compra_id,
                numero_parcela=i,
                data_vencimento=vencimento,
                valor_parcela=val,
                status="Pendente",
            )
        )


def signed_nf_value(valor: float, tipo_documento: Optional[str]) -> float:
    val = float(valor or 0.0)
    if tipo_documento == "devolucao_credito":
        return -abs(val)
    return val


def get_projeto_compras_valor(db: Session, projeto_id: str) -> float:
    """
    Calcula o total realizado em compras/NFs alocado a uma fase/obra específica,
    somando as alocações em `nf_alocacao_fase` (e fallback legado de `compra` sem alocação).
    """
    allocs = (
        db.query(NfAlocacaoFase, Compra)
        .join(Compra, NfAlocacaoFase.compra_id == Compra.id)
        .filter(NfAlocacaoFase.projeto_id == projeto_id)
        .all()
    )
    allocated_compra_ids = set()
    total = 0.0
    for al, comp in allocs:
        allocated_compra_ids.add(comp.id)
        total += signed_nf_value(float(al.valor_alocado or 0), comp.tipo_documento)

    legacy_compras = db.query(Compra).filter(Compra.projeto_id == projeto_id).all()
    for comp in legacy_compras:
        if comp.id not in allocated_compra_ids:
            has_any_alloc = db.query(NfAlocacaoFase).filter_by(compra_id=comp.id).first()
            if not has_any_alloc:
                total += signed_nf_value(float(comp.valor_total or 0), comp.tipo_documento)

    return round(total, 2)


def serialize_alocacoes_compra(db: Session, compra_id: str) -> List[Dict[str, Any]]:
    rows = (
        db.query(NfAlocacaoFase, Projeto)
        .join(Projeto, NfAlocacaoFase.projeto_id == Projeto.id)
        .filter(NfAlocacaoFase.compra_id == compra_id)
        .all()
    )
    return [
        {
            "id": al.id,
            "compra_id": al.compra_id,
            "projeto_id": al.projeto_id,
            "projeto_nome": proj.nome,
            "codigo_obra": proj.codigo_obra,
            "ambiente_id": al.ambiente_id,
            "criterio_split": al.criterio_split,
            "percentual_alocado": float(al.percentual_alocado or 0),
            "valor_alocado": float(al.valor_alocado or 0),
            "observacoes": al.observacoes,
        }
        for al, proj in rows
    ]


def validate_same_client_projects(
    db: Session, cliente_id: Optional[str], projeto_ids: List[str]
) -> Optional[str]:
    if not projeto_ids:
        raise HTTPException(status_code=400, detail="Informe ao menos uma fase/obra para alocação.")

    resolved_cliente_id = cliente_id
    projetos = db.query(Projeto).filter(Projeto.id.in_(projeto_ids)).all()
    found_map = {p.id: p for p in projetos}

    for pid in projeto_ids:
        proj = found_map.get(pid)
        if not proj:
            raise HTTPException(status_code=404, detail=f"Fase/obra '{pid}' não encontrada.")
        if proj.cliente_id:
            if resolved_cliente_id and proj.cliente_id != resolved_cliente_id:
                raise HTTPException(
                    status_code=400,
                    detail=f"A obra '{proj.nome}' pertence a outro cliente ({proj.cliente_id}). O split deve ocorrer dentro do mesmo cliente.",
                )
            if not resolved_cliente_id:
                resolved_cliente_id = proj.cliente_id

    return resolved_cliente_id


def apply_nf_split(
    db: Session,
    compra: Compra,
    criterio_split: str,
    alocacoes_in: List[Dict[str, Any]],
    itens_alocacoes_in: Optional[List[Dict[str, Any]]] = None,
) -> List[NfAlocacaoFase]:
    """
    Aplica ou atualiza o rateio (split) de uma Nota Fiscal / Compra entre uma ou mais fases do mesmo cliente,
    garantindo a invariante SUM(valor_alocado) == compra.valor_total.
    """
    total_nf = round(float(compra.valor_total or 0), 2)
    criterio = (criterio_split or "valor_manual").strip()

    normalized_allocs: List[Dict[str, Any]] = []

    if criterio == "por_item":
        itens_compra = db.query(ItemCompra).filter_by(compra_id=compra.id).all()
        if not itens_compra:
            raise HTTPException(
                status_code=400,
                detail="Esta NF não possui itens detalhados para rateio por item.",
            )

        item_target_map = {
            row["item_compra_id"]: row["projeto_id"]
            for row in (itens_alocacoes_in or [])
            if row.get("item_compra_id") and row.get("projeto_id")
        }

        fase_subtotals: Dict[str, float] = {}
        for it in itens_compra:
            dest_proj_id = item_target_map.get(it.id) or it.projeto_id or compra.projeto_id
            if not dest_proj_id:
                raise HTTPException(
                    status_code=400,
                    detail=f"Item '{it.descricao_nf or it.id}' sem fase/obra de destino definida.",
                )
            old_proj_id = it.projeto_id
            it.projeto_id = dest_proj_id
            if it.item_projeto_id and old_proj_id != dest_proj_id:
                linked_ip = db.query(ItemProjeto).filter_by(id=it.item_projeto_id).first()
                linked_cen = db.query(Cenario).filter_by(id=linked_ip.cenario_id).first() if linked_ip else None
                if not linked_cen or linked_cen.projeto_id != dest_proj_id:
                    old_ip_id = it.item_projeto_id
                    it.item_projeto_id = None
                    db.add(
                        RegistroAuditoria(
                            usuario_nome="Gestor",
                            papel="gestor",
                            acao="desvinculo_wbs_troca_fase",
                            entidade="item_compra",
                            entidade_id=it.id,
                            detalhes={
                                "compra_id": compra.id,
                                "fase_anterior": old_proj_id,
                                "fase_nova": dest_proj_id,
                                "item_projeto_removido": old_ip_id,
                            },
                        )
                    )
            sub = float(it.qtd_comprada or 0) * float(it.preco_unitario_real or 0)
            fase_subtotals[dest_proj_id] = fase_subtotals.get(dest_proj_id, 0.0) + sub

        soma_itens = sum(fase_subtotals.values())
        if soma_itens <= 0:
            raise HTTPException(
                status_code=400,
                detail="Soma dos itens da NF é zero; utilize split por percentual ou valor manual.",
            )

        fases_ordenadas = list(fase_subtotals.items())
        acumulado = 0.0
        for idx, (pid, sub) in enumerate(fases_ordenadas):
            proporcao = sub / soma_itens
            if idx < len(fases_ordenadas) - 1:
                val = round(total_nf * proporcao, 2)
                acumulado += val
            else:
                val = round(total_nf - acumulado, 2)
            pct = round((val / total_nf) * 100, 3) if total_nf > 0 else 0.0
            normalized_allocs.append(
                {
                    "projeto_id": pid,
                    "ambiente_id": None,
                    "percentual_alocado": pct,
                    "valor_alocado": val,
                    "observacoes": f"Rateio automático por itens da NF ({pct:.1f}%)",
                }
            )

    elif criterio == "unico":
        if not alocacoes_in or not alocacoes_in[0].get("projeto_id"):
            raise HTTPException(status_code=400, detail="Informe a fase/obra de destino.")
        normalized_allocs = [
            {
                "projeto_id": alocacoes_in[0]["projeto_id"],
                "ambiente_id": alocacoes_in[0].get("ambiente_id"),
                "percentual_alocado": 100.0,
                "valor_alocado": total_nf,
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
                val = round(total_nf * (pct / 100.0), 2)
                acumulado += val
            else:
                val = round(total_nf - acumulado, 2)
            normalized_allocs.append(
                {
                    "projeto_id": a["projeto_id"],
                    "ambiente_id": a.get("ambiente_id"),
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
        if abs(soma_val - total_nf) > 0.02:
            raise HTTPException(
                status_code=400,
                detail=f"Soma dos valores alocados (R$ {soma_val:.2f}) diverge do total da NF (R$ {total_nf:.2f}).",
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
                val = round(total_nf - acumulado, 2)
            pct = round((val / total_nf) * 100.0, 3) if total_nf > 0 else 0.0
            normalized_allocs.append(
                {
                    "projeto_id": a["projeto_id"],
                    "ambiente_id": a.get("ambiente_id"),
                    "percentual_alocado": pct,
                    "valor_alocado": val,
                    "observacoes": a.get("observacoes"),
                }
            )

    resolved_cliente_id = validate_same_client_projects(
        db, compra.cliente_id, [a["projeto_id"] for a in normalized_allocs]
    )
    if resolved_cliente_id and not compra.cliente_id:
        compra.cliente_id = resolved_cliente_id

    # Atualiza projeto_id legado apenas quando 100% em uma fase; se rateada, deixa None para evitar leitura parcial ambígua
    if len(normalized_allocs) == 1:
        compra.projeto_id = normalized_allocs[0]["projeto_id"]
        proj_unico = db.query(Projeto).filter_by(id=compra.projeto_id).first()
        if proj_unico and proj_unico.projeto_macro_id:
            compra.projeto_macro_id = proj_unico.projeto_macro_id
    else:
        compra.projeto_id = None

    # Bloqueio pessimista na compra alvo para evitar corrida em splits concorrentes
    compra = db.query(Compra).filter_by(id=compra.id).with_for_update().first() or compra

    # Substitui alocações anteriores
    db.query(ItemCompra).filter_by(compra_id=compra.id).update({"alocacao_id": None})
    db.query(NfAlocacaoFase).filter_by(compra_id=compra.id).delete()
    db.flush()

    novas_alocacoes: List[NfAlocacaoFase] = []
    alloc_by_proj: Dict[str, str] = {}
    for item in normalized_allocs:
        nova = NfAlocacaoFase(
            compra_id=compra.id,
            projeto_id=item["projeto_id"],
            ambiente_id=item.get("ambiente_id"),
            criterio_split=criterio if len(normalized_allocs) > 1 else "unico",
            percentual_alocado=item["percentual_alocado"],
            valor_alocado=item["valor_alocado"],
            observacoes=item.get("observacoes"),
        )
        db.add(nova)
        db.flush()
        novas_alocacoes.append(nova)
        alloc_by_proj[item["projeto_id"]] = nova.id

    if criterio == "por_item":
        for it in db.query(ItemCompra).filter_by(compra_id=compra.id).all():
            if it.projeto_id and it.projeto_id in alloc_by_proj:
                it.alocacao_id = alloc_by_proj[it.projeto_id]
    elif criterio == "unico" and len(novas_alocacoes) == 1:
        dest_pid = novas_alocacoes[0].projeto_id
        dest_alloc_id = novas_alocacoes[0].id
        for it in db.query(ItemCompra).filter_by(compra_id=compra.id).all():
            old_pid = it.projeto_id
            it.projeto_id = dest_pid
            it.alocacao_id = dest_alloc_id
            if it.item_projeto_id and old_pid != dest_pid:
                linked_ip = db.query(ItemProjeto).filter_by(id=it.item_projeto_id).first()
                linked_cen = db.query(Cenario).filter_by(id=linked_ip.cenario_id).first() if linked_ip else None
                if not linked_cen or linked_cen.projeto_id != dest_pid:
                    old_ip_id = it.item_projeto_id
                    it.item_projeto_id = None
                    db.add(
                        RegistroAuditoria(
                            usuario_nome="Gestor",
                            papel="gestor",
                            acao="desvinculo_wbs_troca_fase",
                            entidade="item_compra",
                            entidade_id=it.id,
                            detalhes={
                                "compra_id": compra.id,
                                "fase_anterior": old_pid,
                                "fase_nova": dest_pid,
                                "item_projeto_removido": old_ip_id,
                            },
                        )
                    )
    elif criterio in ("percentual", "valor_manual") and len(novas_alocacoes) > 1:
        for it in db.query(ItemCompra).filter_by(compra_id=compra.id).all():
            if it.item_projeto_id:
                old_ip_id = it.item_projeto_id
                it.item_projeto_id = None
                db.add(
                    RegistroAuditoria(
                        usuario_nome="Gestor",
                        papel="gestor",
                        acao="desvinculo_wbs_rateio_percentual",
                        entidade="item_compra",
                        entidade_id=it.id,
                        detalhes={
                            "compra_id": compra.id,
                            "criterio": criterio,
                            "item_projeto_removido": old_ip_id,
                        },
                    )
                )

    db.add(
        RegistroAuditoria(
            usuario_nome="Gestor",
            papel="gestor",
            acao="split_nf_fases",
            entidade="compra",
            entidade_id=compra.id,
            detalhes={
                "numero_nf": compra.numero_nf,
                "valor_total": total_nf,
                "criterio": criterio,
                "alocacoes": [
                    {"projeto_id": a.projeto_id, "valor_alocado": float(a.valor_alocado)}
                    for a in novas_alocacoes
                ],
            },
        )
    )

    return novas_alocacoes


def compute_sha256_bytes(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def _nfc(text: Optional[str]) -> str:
    return unicodedata.normalize("NFC", text) if text else ""


def _ascii_lower(text: Optional[str]) -> str:
    if not text:
        return ""
    nfkd = unicodedata.normalize("NFKD", text)
    return "".join(c for c in nfkd if not unicodedata.combining(c)).lower().strip()


def scan_repositorio_nfs_folder(
    db: Session,
    cliente_id: str,
    pasta_path: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Indexa recursivamente arquivos fiscais de `04. Rep_NFs` (incluindo subpastas `Materiais/` e `Serviços/`),
    calcula SHA-256 para detectar duplicados e cruza com `compra` (Materiais) e `servico_mao_obra` (Serviços).
    """
    cliente = db.query(Cliente).filter_by(id=cliente_id).first()
    if not cliente:
        raise HTTPException(status_code=404, detail="Cliente não encontrado")

    candidate_dirs: List[Path] = []
    if pasta_path:
        candidate_dirs.append(Path(pasta_path))
    else:
        resolved_parents = Path(__file__).resolve().parents
        candidate_dirs.extend(
            [
                Path("/clientes/icenv_2026/01_Projetos_e_Especificacoes/04. Rep_NFs"),
                Path("/app/uploads/rep_nfs") / cliente_id,
                Path("/data"),
            ]
            + (
                [resolved_parents[4] / "clientes/icenv_2026/01_Projetos_e_Especificacoes/04. Rep_NFs"]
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
            "mensagem": "Pasta física não montada/encontrada no ambiente do servidor. Informe um caminho montado ou envie os arquivos via upload.",
            "arquivos": [],
            "duplicados_detectados": [],
            "resumo": {
                "total_arquivos": 0,
                "ja_ingeridos": 0,
                "pendentes": 0,
                "duplicados": 0,
                "materiais_total": 0,
                "materiais_ingeridos": 0,
                "servicos_total": 0,
                "servicos_ingeridos": 0,
            },
        }

    existing_compras = db.query(Compra).filter(
        (Compra.cliente_id == cliente_id) | (Compra.cliente_id.is_(None))
    ).all()
    hash_to_compra = {c.arquivo_hash_sha256: c for c in existing_compras if c.arquivo_hash_sha256}
    name_to_compra: Dict[str, Compra] = {}
    for c in existing_compras:
        if c.foto_nf_url:
            name_to_compra[_nfc(os.path.basename(c.foto_nf_url)).lower()] = c
            name_to_compra[_ascii_lower(os.path.basename(c.foto_nf_url))] = c
        if c.arquivo_repositorio_path:
            name_to_compra[_nfc(os.path.basename(c.arquivo_repositorio_path)).lower()] = c
            name_to_compra[_ascii_lower(os.path.basename(c.arquivo_repositorio_path))] = c
        if c.id == "compra-sodimac-1918242567":
            name_to_compra["danfe nf-e.pdf"] = c

    existing_servicos = db.query(ServicoMaoObra).filter(
        (ServicoMaoObra.cliente_id == cliente_id) | (ServicoMaoObra.cliente_id.is_(None))
    ).all()
    hash_to_servico = {s.arquivo_hash_sha256: s for s in existing_servicos if s.arquivo_hash_sha256}
    name_to_servico: Dict[str, ServicoMaoObra] = {}
    for s in existing_servicos:
        if s.arquivo_repositorio_path:
            name_to_servico[_nfc(os.path.basename(s.arquivo_repositorio_path)).lower()] = s
            name_to_servico[_ascii_lower(os.path.basename(s.arquivo_repositorio_path))] = s

    seen_hashes: Dict[str, str] = {}
    arquivos_out: List[Dict[str, Any]] = []
    duplicados_out: List[Dict[str, Any]] = []

    entries = [
        p
        for p in target_dir.rglob("*")
        if p.is_file()
        and not p.name.startswith(".")
        and p.suffix.lower() in SUPPORTED_NF_EXTENSIONS
    ]
    entries.sort(key=lambda p: p.relative_to(target_dir).as_posix().lower())

    for entry in entries:
        rel_posix = _nfc(entry.relative_to(target_dir).as_posix())
        parent_parts_norm = [_ascii_lower(part) for part in entry.relative_to(target_dir).parts[:-1]]
        if any("servic" in part for part in parent_parts_norm):
            tipo_pasta = "servicos"
        elif any("materi" in part for part in parent_parts_norm):
            tipo_pasta = "materiais"
        else:
            tipo_pasta = "raiz"

        raw_bytes = entry.read_bytes()
        sha256 = compute_sha256_bytes(raw_bytes)
        is_duplicate_in_folder = sha256 in seen_hashes
        duplicate_of = seen_hashes.get(sha256)
        if not is_duplicate_in_folder:
            seen_hashes[sha256] = rel_posix
        else:
            duplicados_out.append(
                {
                    "arquivo": rel_posix,
                    "duplicado_de": duplicate_of,
                    "sha256": sha256,
                }
            )

        name_nfc = _nfc(entry.name).lower()
        name_ascii = _ascii_lower(entry.name)

        matched_compra = None
        matched_servico = None
        if tipo_pasta == "servicos":
            matched_servico = (
                hash_to_servico.get(sha256)
                or name_to_servico.get(name_nfc)
                or name_to_servico.get(name_ascii)
            )
            if not matched_servico:
                matched_compra = (
                    hash_to_compra.get(sha256)
                    or name_to_compra.get(name_nfc)
                    or name_to_compra.get(name_ascii)
                )
        else:
            matched_compra = (
                hash_to_compra.get(sha256)
                or name_to_compra.get(name_nfc)
                or name_to_compra.get(name_ascii)
            )
            if not matched_compra:
                matched_servico = (
                    hash_to_servico.get(sha256)
                    or name_to_servico.get(name_nfc)
                    or name_to_servico.get(name_ascii)
                )

        is_ingested = bool(matched_compra or matched_servico)

        arquivos_out.append(
            {
                "nome_arquivo": _nfc(entry.name),
                "caminho": str(entry),
                "caminho_relativo": rel_posix,
                "tipo_pasta": tipo_pasta,
                "tamanho_bytes": len(raw_bytes),
                "extensao": entry.suffix.lower(),
                "sha256": sha256,
                "duplicado_de": duplicate_of,
                "status_ingestao": "duplicado" if is_duplicate_in_folder else ("ingerido" if is_ingested else "pendente"),
                "compra_id": matched_compra.id if matched_compra else None,
                "servico_id": matched_servico.id if matched_servico else None,
                "numero_nf": (
                    matched_compra.numero_nf
                    if matched_compra
                    else (matched_servico.numero_nfse if matched_servico else None)
                ),
                "numero_nfse": matched_servico.numero_nfse if matched_servico else None,
                "valor_total": (
                    float(matched_compra.valor_total)
                    if matched_compra
                    else (float(matched_servico.valor_contratado) if matched_servico else None)
                ),
            }
        )

    mat_files = [a for a in arquivos_out if a["tipo_pasta"] != "servicos"]
    srv_files = [a for a in arquivos_out if a["tipo_pasta"] == "servicos"]

    return {
        "cliente_id": cliente_id,
        "pasta_verificada": str(target_dir),
        "pasta_acessivel": True,
        "arquivos": arquivos_out,
        "duplicados_detectados": duplicados_out,
        "resumo": {
            "total_arquivos": len(arquivos_out),
            "ja_ingeridos": sum(1 for a in arquivos_out if a["status_ingestao"] == "ingerido"),
            "pendentes": sum(1 for a in arquivos_out if a["status_ingestao"] == "pendente"),
            "duplicados": len(duplicados_out),
            "materiais_total": len(mat_files),
            "materiais_ingeridos": sum(1 for a in mat_files if a["status_ingestao"] == "ingerido"),
            "servicos_total": len(srv_files),
            "servicos_ingeridos": sum(1 for a in srv_files if a["status_ingestao"] == "ingerido"),
        },
    }
