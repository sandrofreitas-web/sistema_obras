import hashlib
import logging
import os
import unicodedata
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Optional
from sqlalchemy.orm import Session

from app.models.entities import (
    Compra,
    Fornecedor,
    ItemCompra,
    NfAlocacaoFase,
    PagamentoMaoObra,
    ParcelaPagamento,
    Projeto,
    ServicoAlocacaoFase,
    ServicoMaoObra,
)
from app.services.servico_service import (
    apply_servico_split,
    recalc_servico_pago_acumulado,
)

logger = logging.getLogger(__name__)

_resolved_parents = Path(__file__).resolve().parents
BASE_SPEC_CANDIDATES = [
    Path("/clientes/icenv_2026/01_Projetos_e_Especificacoes"),
] + (
    [_resolved_parents[4] / "clientes/icenv_2026/01_Projetos_e_Especificacoes"]
    if len(_resolved_parents) > 4
    else []
)


def _resolve_spec_dir() -> Optional[Path]:
    return next((p for p in BASE_SPEC_CANDIDATES if p.exists() and p.is_dir()), None)


def _sha256_rel(spec_dir: Optional[Path], rel_path: Optional[str]) -> Optional[str]:
    if not spec_dir or not rel_path:
        return None
    target = spec_dir / rel_path
    if target.exists() and target.is_file():
        return hashlib.sha256(target.read_bytes()).hexdigest()
    # Busca normalizada NFC no diretório pai
    parent = target.parent
    if parent.exists() and parent.is_dir():
        target_nfc = unicodedata.normalize("NFC", target.name).lower()
        for child in parent.iterdir():
            if child.is_file() and unicodedata.normalize("NFC", child.name).lower() == target_nfc:
                return hashlib.sha256(child.read_bytes()).hexdigest()
    return None


def _migrate_locabem_from_compras(db: Session, spec_dir: Optional[Path]) -> None:
    """
    Move as 2 NFS-e da Locabem (8 e 35) da tabela `compra` (Materiais) para `servico_mao_obra` (Serviços),
    preservando sua fase original e removendo registros de compra sem deixar órfãos.
    """
    locabem_compras = (
        db.query(Compra)
        .filter(
            (Compra.arquivo_repositorio_path.ilike("%Locabem%"))
            | (Compra.foto_nf_url.ilike("%Locabem%"))
        )
        .all()
    )
    # Também checa por fornecedor Locabem com NF 8 ou 35
    locabem_forn_ids = [
        f.id
        for f in db.query(Fornecedor).filter(Fornecedor.nome.ilike("%Locabem%")).all()
    ]
    if locabem_forn_ids:
        extra = (
            db.query(Compra)
            .filter(Compra.fornecedor_id.in_(locabem_forn_ids))
            .filter(Compra.numero_nf.in_(["8", "35", "008", "035"]))
            .all()
        )
        known_ids = {c.id for c in locabem_compras}
        for c in extra:
            if c.id not in known_ids:
                locabem_compras.append(c)

    for comp in locabem_compras:
        alloc = db.query(NfAlocacaoFase).filter_by(compra_id=comp.id).first()
        num_clean = (comp.numero_nf or "").strip().lstrip("0") or ""
        if alloc:
            fase_id = alloc.projeto_id
        elif num_clean == "8" or "09Nov" in (comp.arquivo_repositorio_path or ""):
            fase_id = "proj-icenv-pastoral"
        else:
            fase_id = "proj-icenv-masculino"

        db.query(ItemCompra).filter_by(compra_id=comp.id).delete()
        db.query(ParcelaPagamento).filter_by(compra_id=comp.id).delete()
        db.query(NfAlocacaoFase).filter_by(compra_id=comp.id).delete()
        db.delete(comp)
        db.flush()
        logger.info(f"NFS-e Locabem NF {num_clean} removida da tabela compra e migrada para Serviços (fase {fase_id}).")

    # Garante registros canônicos das 2 NFS-e da Locabem em ServicoMaoObra
    locabem_specs = [
        {
            "id": "nfse-locabem-008",
            "pag_id": "pag-locabem-nfse008",
            "projeto_id": "proj-icenv-pastoral",
            "codigo_servico": "NFSE-008",
            "titulo": "Locação de Caçamba Estacionária — NFS-e 8 (Locabem)",
            "escopo_etapa": "Referente locação de 01 caçamba Rua Luiz Antônio dos Santos, 54 — Santa Terezinha (Retirada de entulho Casa Pastoral)",
            "numero_nfse": "8",
            "chave_acesso_nfse": "35503082222509495000111000000000000826114776760658",
            "data_emissao": date(2026, 11, 9),
            "arquivo": "04. Rep_NFs/Serviços/IGREJA CRISTÃ_Locabem_09Nov.pdf",
        },
        {
            "id": "nfse-locabem-035",
            "pag_id": "pag-locabem-nfse035",
            "projeto_id": "proj-icenv-masculino",
            "codigo_servico": "NFSE-035",
            "titulo": "Locação de Caçamba Estacionária — NFS-e 35 (Locabem)",
            "escopo_etapa": "Referente locação de 01 caçamba Rua Luiz Antônio dos Santos, 54 — Santa Terezinha (Retirada de entulho Banheiro Feminino)",
            "numero_nfse": "35",
            "chave_acesso_nfse": "35503082222509495000111000000000003526112052419717",
            "data_emissao": date(2026, 11, 12),
            "arquivo": "04. Rep_NFs/Serviços/IGREJA CRISTÃ_Locabem_12Nov.pdf",
        },
    ]

    for spec in locabem_specs:
        sha = _sha256_rel(spec_dir, spec["arquivo"])
        srv = db.query(ServicoMaoObra).filter_by(id=spec["id"]).first()
        if not srv:
            srv = db.query(ServicoMaoObra).filter_by(chave_acesso_nfse=spec["chave_acesso_nfse"]).first()
        if not srv:
            srv = ServicoMaoObra(
                id=spec["id"],
                cliente_id="cli-icenv",
                projeto_macro_id="macro-icenv-2026",
                projeto_id=spec["projeto_id"],
                codigo_servico=spec["codigo_servico"],
                titulo=spec["titulo"],
                prestador_nome="Locabem Locação de Caçambas LTDA",
                cnpj_prestador="22.509.495/0001-11",
                escopo_etapa=spec["escopo_etapa"],
                categoria="cacamba_limpeza",
                regime="empreitada_fechada",
                unidade="sv",
                quantidade=Decimal("1.00"),
                valor_unitario=Decimal("500.00"),
                valor_contratado=Decimal("500.00"),
                valor_pago_acumulado=Decimal("500.00"),
                percentual_executado=100,
                data_inicio=spec["data_emissao"],
                data_previsao_fim=spec["data_emissao"],
                status="Concluído",
                origem_documento="nfse",
                numero_nfse=spec["numero_nfse"],
                chave_acesso_nfse=spec["chave_acesso_nfse"],
                arquivo_repositorio_path=spec["arquivo"],
                arquivo_hash_sha256=sha,
                observacoes=f"DANFSe v2.0 NFS-e {spec['numero_nfse']} — Locabem (Chave PIX 22.509.495/0001-11).",
            )
            db.add(srv)
            db.flush()
            apply_servico_split(db, srv, "unico", [{"projeto_id": spec["projeto_id"]}])
        else:
            srv.cliente_id = srv.cliente_id or "cli-icenv"
            srv.projeto_macro_id = srv.projeto_macro_id or "macro-icenv-2026"
            srv.origem_documento = "nfse"
            srv.categoria = "cacamba_limpeza"
            srv.arquivo_repositorio_path = spec["arquivo"]
            if sha:
                srv.arquivo_hash_sha256 = sha
            if not db.query(ServicoAlocacaoFase).filter_by(servico_id=srv.id).first():
                apply_servico_split(db, srv, "unico", [{"projeto_id": spec["projeto_id"]}])

        pag = db.query(PagamentoMaoObra).filter_by(id=spec["pag_id"]).first()
        if not pag:
            db.add(
                PagamentoMaoObra(
                    id=spec["pag_id"],
                    cliente_id="cli-icenv",
                    projeto_id=spec["projeto_id"],
                    servico_mo_id=srv.id,
                    prestador_nome="Locabem Locação de Caçambas LTDA",
                    descricao_parcela=f"NFS-e {spec['numero_nfse']} — Locação de 01 Caçamba",
                    data_pagamento=spec["data_emissao"],
                    valor_pago=Decimal("500.00"),
                    forma_pagamento="Pix",
                    status="Pago",
                    numero_nfse=spec["numero_nfse"],
                    arquivo_comprovante_path=spec["arquivo"],
                    observacoes=f"DANFSe NFS-e {spec['numero_nfse']} ({os.path.basename(spec['arquivo'])}).",
                )
            )


def _unify_carlinhos_nfse_107(db: Session, spec_dir: Optional[Path]) -> None:
    """
    Remove a duplicação legada (`mo-pastoral-carlinhos` + `mo-feminino-carlinhos`)
    e consolida a NFS-e 107 (R$ 3.800,00) em 1 único registro rateado 50% OBRA-01 / 50% OBRA-02.
    """
    for old_pag_id in ("pag-carlinhos-nfse107-pas", "pag-carlinhos-nfse107-fem"):
        old_p = db.query(PagamentoMaoObra).filter_by(id=old_pag_id).first()
        if old_p:
            db.delete(old_p)
    db.flush()

    for old_srv_id in ("mo-pastoral-carlinhos", "mo-feminino-carlinhos"):
        old_s = db.query(ServicoMaoObra).filter_by(id=old_srv_id).first()
        if old_s:
            db.query(ServicoAlocacaoFase).filter_by(servico_id=old_s.id).delete()
            db.delete(old_s)
    db.flush()

    chave_107 = "35503082216950559000112000000000010726118447582223"
    repo_rel = "04. Rep_NFs/Serviços/NFe _Serviço Eletrecista.pdf"
    sha_107 = _sha256_rel(spec_dir, repo_rel)

    srv = db.query(ServicoMaoObra).filter_by(id="nfse-carlinhos-107").first()
    if not srv:
        srv = db.query(ServicoMaoObra).filter_by(chave_acesso_nfse=chave_107).first()

    if not srv:
        srv = ServicoMaoObra(
            id="nfse-carlinhos-107",
            cliente_id="cli-icenv",
            projeto_macro_id="macro-icenv-2026",
            projeto_id=None,
            codigo_servico="NFSE-107",
            titulo="Instalações Elétricas (QDCs, Circuitos & Aterramento) — NFS-e 107",
            prestador_nome="Carlinhos (José Carlos dos Santos — MEI)",
            prestador_contato="(11) 97218-4909",
            cnpj_prestador="16.950.559/0001-12",
            escopo_etapa=(
                "14 serviços elétricos (DANFSe NFS-e 107 / DPS 51): circuitos 220V/127V chuveiro, aquecedor e secador CP; "
                "fotocélula e circuito 220V portão; troca/montagem QDCs CP e BF; circuito chuveiro, tomada pia e iluminação BF; "
                "disjuntor bipolar 63A e haste de aterramento."
            ),
            categoria="hidraulica_eletrica",
            regime="empreitada_fechada",
            unidade="sv",
            quantidade=Decimal("1.00"),
            valor_unitario=Decimal("3800.00"),
            valor_contratado=Decimal("3800.00"),
            valor_pago_acumulado=Decimal("3800.00"),
            percentual_executado=100,
            data_inicio=date(2026, 11, 27),
            data_previsao_fim=date(2026, 11, 27),
            status="Concluído",
            origem_documento="nfse",
            numero_nfse="107",
            chave_acesso_nfse=chave_107,
            arquivo_repositorio_path=repo_rel,
            arquivo_hash_sha256=sha_107,
            observacoes="NFS-e 107 / DPS 51 — Rateio 50% Casa Pastoral (OBRA-01) / 50% Banheiro Feminino (OBRA-02).",
        )
        db.add(srv)
        db.flush()
        apply_servico_split(
            db,
            srv,
            "percentual",
            [
                {
                    "projeto_id": "proj-icenv-pastoral",
                    "percentual_alocado": 50.0,
                    "observacoes": "50% Instalações Elétricas Casa Pastoral & Portão/Fotocélula",
                },
                {
                    "projeto_id": "proj-icenv-masculino",
                    "percentual_alocado": 50.0,
                    "observacoes": "50% Instalações Elétricas Banheiro Feminino (QDC, chuveiro, tomada, iluminação, aterramento)",
                },
            ],
        )
    else:
        srv.origem_documento = "nfse"
        srv.arquivo_repositorio_path = repo_rel
        if sha_107:
            srv.arquivo_hash_sha256 = sha_107
        if not db.query(ServicoAlocacaoFase).filter_by(servico_id=srv.id).first():
            apply_servico_split(
                db,
                srv,
                "percentual",
                [
                    {"projeto_id": "proj-icenv-pastoral", "percentual_alocado": 50.0},
                    {"projeto_id": "proj-icenv-masculino", "percentual_alocado": 50.0},
                ],
            )

    pag = db.query(PagamentoMaoObra).filter_by(id="pag-carlinhos-nfse107").first()
    if not pag:
        db.add(
            PagamentoMaoObra(
                id="pag-carlinhos-nfse107",
                cliente_id="cli-icenv",
                projeto_id=None,
                servico_mo_id=srv.id,
                prestador_nome="Carlinhos (José Carlos dos Santos — MEI)",
                descricao_parcela="Quitação Integral NFS-e 107 (Serviços Elétricos CP + BF)",
                data_pagamento=date(2026, 11, 27),
                valor_pago=Decimal("3800.00"),
                forma_pagamento="Pix",
                status="Pago",
                numero_nfse="107",
                arquivo_comprovante_path=repo_rel,
                observacoes="NFS-e 107 / DPS 51 (14 itens elétricos rateados 50% OBRA-01 / 50% OBRA-02).",
            )
        )


def _seed_orcamentos_wagner(db: Session, spec_dir: Optional[Path]) -> None:
    """
    Concilia os 4 orçamentos reais de `05_Orçamentos/` (Banheiros, Extras e Contrapiso)
    e garante as 6 parcelas exatas do Profissional Wagner sem duplicidades.
    """
    # Garantir OBRA-03 com orçamento de mão de obra de R$ 4.800,00 (Orçamento_contrapiso.pdf)
    proj_contrapiso = db.query(Projeto).filter_by(id="proj-icenv-contrapiso").first()
    if proj_contrapiso:
        if float(proj_contrapiso.orcamento_mao_obra or 0) <= 0:
            proj_contrapiso.orcamento_mao_obra = Decimal("4800.00")
        if float(proj_contrapiso.orcamento_teto or 0) <= 0:
            proj_contrapiso.orcamento_teto = Decimal("4800.00") + Decimal(str(proj_contrapiso.orcamento_materiais or 0))

    orcamentos_specs = [
        {
            "id": "mo-pastoral-wagner",
            "projeto_id": "proj-icenv-pastoral",
            "codigo_servico": "SRV-01",
            "titulo": "Empreitada Geral Civil & MEP — Banheiro Casa Pastoral",
            "escopo_etapa": (
                "Construção de banheiro 3,00m x 1,10m x 2,80m na Casa Pastoral: retirada de beiral de concreto do quintal; "
                "retirada das duas janelas dos dormitórios (fechar uma e abrir outra para o quintal lateral; ajustar outra com a porta do banheiro); "
                "amaciamento e pintura das três paredes dos dormitórios e laterais externas da casa; "
                "reboco, pintura, hidráulica, elétrica, piso, azulejo, gesso no teto, vitrô, bacia e lavatório; entulho na caçamba."
            ),
            "categoria": "empreitada_global",
            "regime": "empreitada_fechada",
            "valor_contratado": Decimal("17000.00"),
            "percentual_executado": 100,
            "data_inicio": date(2026, 10, 13),
            "data_previsao_fim": date(2026, 11, 2),
            "status": "Concluído",
            "arquivo": "05_Orçamentos/Orçamento_Banheiros_2026.pdf",
            "observacoes": "Orçamento de 24/05/2026 (R$ 17.000,00). Quitado integralmente em 3 parcelas.",
        },
        {
            "id": "mo-masculino-wagner",
            "projeto_id": "proj-icenv-masculino",
            "codigo_servico": "SRV-02",
            "titulo": "Empreitada Geral Civil & MEP — Banheiro Feminino (Igreja)",
            "escopo_etapa": (
                "Reforma completa de vestiário/banheiro da Igreja: retirada de todas as divisórias, revestimentos e piso existentes com descarte em caçamba; "
                "nova instalação hidráulica para chuveiro e bacias com caixa acoplada, elétrica, divisórias com mármore/laminado, "
                "assentamento de piso, azulejo, gesso no teto e instalação de porta."
            ),
            "categoria": "empreitada_global",
            "regime": "empreitada_fechada",
            "valor_contratado": Decimal("15500.00"),
            "percentual_executado": 60,
            "data_inicio": date(2026, 11, 3),
            "data_previsao_fim": date(2026, 12, 12),
            "status": "Em Execução",
            "arquivo": "05_Orçamentos/Orçamento_Banheiros_2026.pdf",
            "observacoes": "Orçamento de 24/05/2026 (R$ 15.500,00). Frente 2ª Fase do Bloco Sanitário.",
        },
        {
            "id": "mo-extras-wagner",
            "projeto_id": "proj-icenv-masculino",
            "codigo_servico": "ADT-01",
            "titulo": "Aditivo Extras — Pintura Dormitórios/Laterais, Paredes, Telhas e Rufos",
            "escopo_etapa": (
                "Orçamento extra de serviços: pintura ampliada dos dormitórios e laterais da casa; "
                "demolição e retirada de paredes excedentes com remoção para caçamba; "
                "troca de telhas e manutenções nos rufos e canaletas do banheiro."
            ),
            "categoria": "aditivo_extra",
            "regime": "aditivo",
            "valor_contratado": Decimal("3900.00"),
            "percentual_executado": 50,
            "data_inicio": date(2026, 11, 17),
            "data_previsao_fim": date(2026, 12, 12),
            "status": "Em Execução",
            "arquivo": "05_Orçamentos/Orçamento_servicos Extras.pdf",
            "observacoes": "Orçamento_servicos Extras.pdf (R$ 3.900,00) — rateável entre Casa Pastoral (OBRA-01) e Banheiro Feminino (OBRA-02).",
        },
        {
            "id": "mo-contrapiso-wagner",
            "projeto_id": "proj-icenv-contrapiso",
            "codigo_servico": "SRV-03",
            "titulo": "Contrapiso Desempenado — Quintal da Casa do Pastor e Garagem",
            "escopo_etapa": "Orçamento para execução de contrapiso desempenado em todo o quintal da casa do Pastor e na garagem (Mão de obra R$ 4.800,00).",
            "categoria": "demolicao_civil",
            "regime": "empreitada_fechada",
            "valor_contratado": Decimal("4800.00"),
            "percentual_executado": 0,
            "data_inicio": date(2026, 12, 11),
            "data_previsao_fim": date(2026, 12, 22),
            "status": "Contratado",
            "arquivo": "05_Orçamentos/Orçamento_contrapiso.pdf",
            "observacoes": "Orçamento_contrapiso.pdf (R$ 4.800,00) vinculado à OBRA-03.",
        },
    ]

    for spec in orcamentos_specs:
        sha = _sha256_rel(spec_dir, spec["arquivo"])
        srv = db.query(ServicoMaoObra).filter_by(id=spec["id"]).first()
        if not srv:
            srv = ServicoMaoObra(
                id=spec["id"],
                cliente_id="cli-icenv",
                projeto_macro_id="macro-icenv-2026",
                projeto_id=spec["projeto_id"],
                codigo_servico=spec["codigo_servico"],
                titulo=spec["titulo"],
                prestador_nome="Profissional Wagner",
                escopo_etapa=spec["escopo_etapa"],
                categoria=spec["categoria"],
                regime=spec["regime"],
                unidade="vb",
                quantidade=Decimal("1.00"),
                valor_unitario=spec["valor_contratado"],
                valor_contratado=spec["valor_contratado"],
                valor_pago_acumulado=Decimal("0.00"),
                percentual_executado=spec["percentual_executado"],
                data_inicio=spec["data_inicio"],
                data_previsao_fim=spec["data_previsao_fim"],
                status=spec["status"],
                origem_documento="orcamento",
                arquivo_repositorio_path=spec["arquivo"],
                arquivo_hash_sha256=sha,
                observacoes=spec["observacoes"],
            )
            db.add(srv)
            db.flush()
            apply_servico_split(db, srv, "unico", [{"projeto_id": spec["projeto_id"]}])
        else:
            srv.cliente_id = srv.cliente_id or "cli-icenv"
            srv.projeto_macro_id = srv.projeto_macro_id or "macro-icenv-2026"
            srv.codigo_servico = srv.codigo_servico or spec["codigo_servico"]
            srv.titulo = spec["titulo"]
            srv.escopo_etapa = spec["escopo_etapa"]
            srv.categoria = spec["categoria"]
            srv.regime = spec["regime"]
            srv.origem_documento = "orcamento"
            srv.arquivo_repositorio_path = spec["arquivo"]
            if sha:
                srv.arquivo_hash_sha256 = sha
            if not srv.data_inicio:
                srv.data_inicio = spec["data_inicio"]
            if not srv.data_previsao_fim:
                srv.data_previsao_fim = spec["data_previsao_fim"]
            if (srv.percentual_executado or 0) == 0 and spec["percentual_executado"] > 0:
                srv.percentual_executado = spec["percentual_executado"]
            if spec["id"] == "mo-pastoral-wagner" and srv.status != "Concluído":
                srv.status = "Concluído"
            # Não sobrescreve alocações se o usuário já configurou split customizado
            if not db.query(ServicoAlocacaoFase).filter_by(servico_id=srv.id).first():
                apply_servico_split(db, srv, "unico", [{"projeto_id": spec["projeto_id"]}])

    # Remove registro legado duplicado/agregado pag-wagner-20261212
    dup_pag = db.query(PagamentoMaoObra).filter_by(id="pag-wagner-20261212").first()
    if dup_pag:
        db.delete(dup_pag)
        db.flush()

    pagamentos_wagner = [
        ("pag-wagner-20261023", "proj-icenv-pastoral", "mo-pastoral-wagner", "1ª Parcela Mão de Obra — Início Casa Pastoral", date(2026, 10, 23), Decimal("8000.00"), "Pago", "1ª Parcela Mão de Obra Wagner (Banheiro Casa Pastoral)"),
        ("pag-wagner-20261106", "proj-icenv-pastoral", "mo-pastoral-wagner", "2ª Parcela Mão de Obra — Avanço Casa Pastoral", date(2026, 11, 6), Decimal("7000.00"), "Pago", "2ª Parcela Mão de Obra Wagner (Banheiro Casa Pastoral)"),
        ("pag-wagner-20261121-pas", "proj-icenv-pastoral", "mo-pastoral-wagner", "Quitação Saldo Final Casa Pastoral", date(2026, 11, 21), Decimal("2000.00"), "Pago", "Quitação Saldo Final Casa Pastoral (parte da 3ª remessa de R$ 8.000)"),
        ("pag-wagner-20261121", "proj-icenv-masculino", "mo-masculino-wagner", "1ª Parcela Banheiro Feminino (parte da 3ª remessa de R$ 8.000)", date(2026, 11, 21), Decimal("6000.00"), "Pago", "Adiantamento Banheiro Feminino (parte da 3ª remessa de R$ 8.000)"),
        ("pag-wagner-20261212-fem", "proj-icenv-masculino", "mo-masculino-wagner", "Saldo Final Banheiro Feminino (4ª Parcela Programada)", date(2026, 12, 12), Decimal("9500.00"), "Programado", "Saldo Final Banheiro Feminino (parte da 4ª parcela programada de R$ 13.400)"),
        ("pag-wagner-20261212-ext", "proj-icenv-masculino", "mo-extras-wagner", "Quitação Extras Telhado/Pintura/Rufos (4ª Parcela Programada)", date(2026, 12, 12), Decimal("3900.00"), "Programado", "Quitação Extras (parte da 4ª parcela programada de R$ 13.400)"),
    ]
    for pid, proj_id, srv_id, desc_p, dt_p, val_p, st_p, obs_p in pagamentos_wagner:
        row = db.query(PagamentoMaoObra).filter_by(id=pid).first()
        if not row:
            db.add(
                PagamentoMaoObra(
                    id=pid,
                    cliente_id="cli-icenv",
                    projeto_id=proj_id,
                    servico_mo_id=srv_id,
                    prestador_nome="Profissional Wagner",
                    descricao_parcela=desc_p,
                    data_pagamento=dt_p,
                    valor_pago=val_p,
                    forma_pagamento="Pix",
                    status=st_p,
                    observacoes=obs_p,
                )
            )
        else:
            row.cliente_id = "cli-icenv"
            row.projeto_id = proj_id
            row.servico_mo_id = srv_id
            row.descricao_parcela = desc_p
            row.data_pagamento = dt_p
            row.valor_pago = val_p
            row.status = st_p
            row.observacoes = obs_p


def seed_servicos_icenv_completo(db: Session) -> None:
    """
    Conciliação completa e idempotente dos serviços ICENV 2026:
    - 05_Orçamentos/ (Banheiros R$ 17k + R$ 15,5k, Extras R$ 3,9k, Contrapiso R$ 4,8k)
    - 04. Rep_NFs/Serviços/ (NFS-e 107 Carlinhos R$ 3,8k rateada 50/50, NFS-e 8 & 35 Locabem R$ 500 cada)
    """
    spec_dir = _resolve_spec_dir()
    _migrate_locabem_from_compras(db, spec_dir)
    _unify_carlinhos_nfse_107(db, spec_dir)
    _seed_orcamentos_wagner(db, spec_dir)
    db.flush()

    for s in db.query(ServicoMaoObra).all():
        recalc_servico_pago_acumulado(db, s.id)

    db.commit()
    logger.info("Conciliação do módulo de Serviços ICENV 2026 concluída.")
