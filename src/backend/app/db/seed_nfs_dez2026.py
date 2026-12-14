import hashlib
import unicodedata
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Optional
from sqlalchemy.orm import Session

from app.models.entities import (
    Cenario,
    Compra,
    Fornecedor,
    ItemCompra,
    Material,
    NfAlocacaoFase,
    Projeto,
)
from app.services.nf_split_service import apply_nf_split, create_parcelas_for_compra

_resolved_parents = Path(__file__).resolve().parents
REP_NFS_CANDIDATES = [
    Path("/clientes/icenv_2026/01_Projetos_e_Especificacoes/04. Rep_NFs"),
] + (
    [_resolved_parents[4] / "clientes/icenv_2026/01_Projetos_e_Especificacoes/04. Rep_NFs"]
    if len(_resolved_parents) > 4
    else []
)


def _resolve_rep_nfs_dir() -> Optional[Path]:
    return next((p for p in REP_NFS_CANDIDATES if p.exists() and p.is_dir()), None)


def _file_sha256(rep_dir: Optional[Path], filename: Optional[str], subdir: str = "Materiais") -> Optional[str]:
    if not rep_dir or not filename:
        return None
    for candidate in (rep_dir / subdir / filename, rep_dir / filename):
        if candidate.exists() and candidate.is_file():
            return hashlib.sha256(candidate.read_bytes()).hexdigest()
    for folder in (rep_dir / subdir, rep_dir):
        if folder.exists() and folder.is_dir():
            target_nfc = unicodedata.normalize("NFC", filename).lower()
            for child in folder.iterdir():
                if child.is_file() and unicodedata.normalize("NFC", child.name).lower() == target_nfc:
                    return hashlib.sha256(child.read_bytes()).hexdigest()
    return None


def _get_or_create_fornecedor(
    db: Session,
    nome: str,
    tipo_parceiro: str = "Geral",
    especialidade: str = "",
    cnpj: Optional[str] = None,
) -> Fornecedor:
    forn = db.query(Fornecedor).filter(Fornecedor.nome.ilike(f"%{nome}%")).first()
    if not forn:
        forn = Fornecedor(
            nome=nome,
            tipo_parceiro=tipo_parceiro,
            especialidade=especialidade,
            cnpj=cnpj,
            status="Homologado",
        )
        db.add(forn)
        db.flush()
    elif cnpj and not forn.cnpj:
        forn.cnpj = cnpj
        db.flush()
    return forn


def seed_dezembro_2026_nfs(db: Session) -> None:
    """
    Carga idempotente das NFs de Dezembro/2026 em 04. Rep_NFs:
    - Zunkeller_11Dez.pdf (PED-282460, R$ 2.200,00 -> Banheiro Feminino)
    - Leroy Merlin_12Dez.pdf (NFC-e 32.789, R$ 1.835,77 -> Banheiro Feminino)
    - TelhaNorte_12Dez.pdf (NFC-e 000046802 / Ctrl 581096, R$ 1.409,70 -> Banheiro Feminino)
    - NF 000190 IGREJA NOVA VIDA.pdf (NF-e 000.000.190 SMA Vidraçaria, R$ 950,00 -> Casa Pastoral)
    """
    rep_dir = _resolve_rep_nfs_dir()
    pastoral_id = "proj-icenv-pastoral"
    feminino_id = "proj-icenv-masculino"
    contrapiso_id = "proj-icenv-contrapiso"

    # Garantir cadastro idempotente da OBRA-03 (3ª Fase Contrapiso garagem e quintal)
    proj_contrapiso = (
        db.query(Projeto)
        .filter((Projeto.id == contrapiso_id) | (Projeto.codigo_obra == "OBRA-03"))
        .first()
    )
    if not proj_contrapiso:
        proj_contrapiso = Projeto(
            id=contrapiso_id,
            cliente_id="cli-icenv",
            projeto_macro_id="macro-icenv-2026",
            codigo_obra="OBRA-03",
            nome="3ª Fase Contrapiso garagem e quintal",
            status="Em Execução",
            mestre_obra="Wagner",
            descricao="Execução de contrapiso armado e drenagem na garagem e quintal ICENV 2026.",
        )
        db.add(proj_contrapiso)
        db.flush()
        db.add(
            Cenario(
                id=f"cenario-{contrapiso_id}-std",
                projeto_id=proj_contrapiso.id,
                nome="Cenário Executivo Padrão",
                ativo=True,
            )
        )
        db.flush()
    else:
        contrapiso_id = proj_contrapiso.id

    forn_zumkeller = _get_or_create_fornecedor(db, "Depósito Zumkeller", "Depósito Local")
    forn_leroy = _get_or_create_fornecedor(
        db, "Leroy Merlin", "Home Center", cnpj="01.438.784/0003-08"
    )
    forn_telha = _get_or_create_fornecedor(
        db, "Telhanorte", "Home Center", cnpj="03.840.986/0010-97"
    )
    forn_sma = _get_or_create_fornecedor(
        db,
        "SMA Vidraçaria e Serralheria LTDA",
        "Vidraçaria & Serralheria",
        "Box temperado, vidros e esquadrias",
        cnpj="56.105.475/0001-05",
    )

    fallback_mat = db.query(Material).first()
    fallback_mat_id = fallback_mat.id if fallback_mat else "mat-br-05"

    def _mat_id(keyword: str, default_id: Optional[str] = None) -> str:
        if default_id and db.query(Material).filter_by(id=default_id).first():
            return default_id
        m = db.query(Material).filter(Material.descricao.ilike(f"%{keyword}%")).first()
        return m.id if m else fallback_mat_id

    # ------------------------------------------------------------------
    # 1. Zunkeller_11Dez.pdf — Pedido 000000282460 (11/12/2026) — R$ 2.200,00 -> OBRA-03 (Contrapiso)
    # ------------------------------------------------------------------
    comp_zum = (
        db.query(Compra)
        .filter((Compra.id == "compra-zumkeller-282460") | (Compra.numero_nf == "PED-282460"))
        .first()
    )
    sha_zum = _file_sha256(rep_dir, "Zunkeller_11Dez.pdf")
    if not comp_zum:
        comp_zum = Compra(
            id="compra-zumkeller-282460",
            cliente_id="cli-icenv",
            projeto_macro_id="macro-icenv-2026",
            projeto_id=contrapiso_id,
            fornecedor_id=forn_zumkeller.id,
            numero_nf="PED-282460",
            arquivo_hash_sha256=sha_zum,
            arquivo_repositorio_path="04. Rep_NFs/Materiais/Zunkeller_11Dez.pdf",
            tipo_documento="compra",
            data_compra=date(2026, 12, 11),
            valor_total=Decimal("2200.00"),
            valor_desconto_geral=Decimal("127.95"),
            forma_pagamento="dinheiro",
            quantidade_parcelas=1,
            foto_nf_url="Zunkeller_11Dez.pdf",
            observacoes=(
                "Pedido 000000282460 (Zunkeller_11Dez.pdf — Vendedor 004 Marcone): "
                "Total produtos R$ 2.327,95 (bruto R$ 2.572,92 - desc. R$ 244,97) fechado em R$ 2.200,00 à vista em dinheiro."
            ),
        )
        db.add(comp_zum)
        db.flush()
        apply_nf_split(db, comp_zum, "unico", [{"projeto_id": contrapiso_id}])
        create_parcelas_for_compra(
            db=db,
            compra_id=comp_zum.id,
            data_compra=comp_zum.data_compra,
            valor_total=2200.00,
            forma_pagamento="dinheiro",
            condicao_pagamento="a_vista",
            quantidade_parcelas=1,
        )
    elif comp_zum.projeto_id != contrapiso_id:
        comp_zum.projeto_id = contrapiso_id
        for it_z in db.query(ItemCompra).filter_by(compra_id=comp_zum.id).all():
            it_z.projeto_id = contrapiso_id
        apply_nf_split(db, comp_zum, "unico", [{"projeto_id": contrapiso_id}])
    if comp_zum and comp_zum.arquivo_repositorio_path == "04. Rep_NFs/Zunkeller_11Dez.pdf":
        comp_zum.arquivo_repositorio_path = "04. Rep_NFs/Materiais/Zunkeller_11Dez.pdf"

    if db.query(ItemCompra).filter_by(compra_id=comp_zum.id).count() == 0:
        aloc_zum = db.query(NfAlocacaoFase).filter_by(compra_id=comp_zum.id).first()
        itens_zum = [
            ("00520 AREIA MEDIA LAVADA METRO", Decimal("3.00"), Decimal("253.47"), _mat_id("Areia")),
            ("00864 VOTORAN CIMENTO TODAS OBRAS 50KG CPII", Decimal("15.00"), Decimal("45.90"), _mat_id("Cimento")),
            ("19444 MALHA LEVE FERRO 20X20 2X3 EQ45", Decimal("14.00"), Decimal("49.00"), _mat_id("Malha")),
            ("26661 KRONA TUBO PVC ESG 75 (9 CX)", Decimal("9.00"), Decimal("20.59"), _mat_id("Tubo", "mat-hid-01")),
            ("27393 KRONA JOELHO 45 ESGOTO PRIM - DN 75", Decimal("1.00"), Decimal("7.73"), _mat_id("Joelho", "mat-hid-01")),
        ]
        for desc_p, q_p, p_p, mat_id in itens_zum:
            db.add(
                ItemCompra(
                    compra_id=comp_zum.id,
                    projeto_id=contrapiso_id,
                    alocacao_id=aloc_zum.id if aloc_zum else None,
                    material_id=mat_id,
                    descricao_nf=desc_p,
                    qtd_comprada=q_p,
                    preco_unitario_real=p_p,
                )
            )

    # ------------------------------------------------------------------
    # 2. Leroy Merlin_12Dez.pdf — NFC-e 32.789 Série 306 (12/12/2026) — R$ 1.835,77
    # ------------------------------------------------------------------
    chave_leroy = "35261201438784000308653060000327991306752301"
    comp_leroy = (
        db.query(Compra)
        .filter((Compra.id == "compra-leroy-32789") | (Compra.chave_acesso == chave_leroy))
        .first()
    )
    sha_leroy = _file_sha256(rep_dir, "Leroy Merlin_12Dez.pdf")
    if not comp_leroy:
        comp_leroy = Compra(
            id="compra-leroy-32789",
            cliente_id="cli-icenv",
            projeto_macro_id="macro-icenv-2026",
            projeto_id=feminino_id,
            fornecedor_id=forn_leroy.id,
            numero_nf="NFC-e 32.789",
            chave_acesso=chave_leroy,
            arquivo_hash_sha256=sha_leroy,
            arquivo_repositorio_path="04. Rep_NFs/Materiais/Leroy Merlin_12Dez.pdf",
            tipo_documento="compra",
            data_compra=date(2026, 12, 12),
            valor_total=Decimal("1835.77"),
            valor_desconto_geral=Decimal("10.29"),
            forma_pagamento="cartao_credito",
            quantidade_parcelas=1,
            foto_nf_url="Leroy Merlin_12Dez.pdf",
            observacoes=(
                "NFC-e 32789 Série 306 (Leroy Merlin_12Dez.pdf): "
                "7 itens (bruto R$ 1.846,06 - desc. R$ 10,29 no limpador pós-obra = R$ 1.835,77 no Cartão de Crédito)."
            ),
        )
        db.add(comp_leroy)
        db.flush()
        apply_nf_split(db, comp_leroy, "unico", [{"projeto_id": feminino_id}])
        create_parcelas_for_compra(
            db=db,
            compra_id=comp_leroy.id,
            data_compra=comp_leroy.data_compra,
            valor_total=1835.77,
            forma_pagamento="cartao_credito",
            condicao_pagamento="parcelado",
            quantidade_parcelas=1,
        )
    elif comp_leroy.arquivo_repositorio_path == "04. Rep_NFs/Leroy Merlin_12Dez.pdf":
        comp_leroy.arquivo_repositorio_path = "04. Rep_NFs/Materiais/Leroy Merlin_12Dez.pdf"

    if db.query(ItemCompra).filter_by(compra_id=comp_leroy.id).count() == 0:
        aloc_leroy = db.query(NfAlocacaoFase).filter_by(compra_id=comp_leroy.id).first()
        itens_leroy = [
            ("03276007449921 TINT PRE AC GL 3,6L LUXENS", Decimal("1.00"), Decimal("212.66"), _mat_id("Tinta")),
            ("07398942317095 LIMPADOR POS-OBRA 1L", Decimal("1.00"), Decimal("38.19"), _mat_id("Limpador")),
            ("07893095331528 LONA PLASTICA PRETA 4X10", Decimal("2.00"), Decimal("31.81"), _mat_id("Lona")),
            ("07894627060711 TORN LV BB MES DEFINIT P", Decimal("3.00"), Decimal("510.53"), _mat_id("Torneira", "mat-lou-03")),
        ]
        for desc_p, q_p, p_p, mat_id in itens_leroy:
            db.add(
                ItemCompra(
                    compra_id=comp_leroy.id,
                    projeto_id=feminino_id,
                    alocacao_id=aloc_leroy.id if aloc_leroy else None,
                    material_id=mat_id,
                    descricao_nf=desc_p,
                    qtd_comprada=q_p,
                    preco_unitario_real=p_p,
                )
            )

    # ------------------------------------------------------------------
    # 3. TelhaNorte_12Dez.pdf — NFC-e 000046802 Série 63 (12/12/2026) — R$ 1.409,70
    # ------------------------------------------------------------------
    chave_telha = "35261203840986001097650630000468021803916201"
    comp_telha = (
        db.query(Compra)
        .filter((Compra.id == "compra-telhanorte-46802") | (Compra.chave_acesso == chave_telha))
        .first()
    )
    sha_telha = _file_sha256(rep_dir, "TelhaNorte_12Dez.pdf")
    if not comp_telha:
        comp_telha = Compra(
            id="compra-telhanorte-46802",
            cliente_id="cli-icenv",
            projeto_macro_id="macro-icenv-2026",
            projeto_id=feminino_id,
            fornecedor_id=forn_telha.id,
            numero_nf="000046802",
            chave_acesso=chave_telha,
            arquivo_hash_sha256=sha_telha,
            arquivo_repositorio_path="04. Rep_NFs/Materiais/TelhaNorte_12Dez.pdf",
            tipo_documento="compra",
            data_compra=date(2026, 12, 12),
            valor_total=Decimal("1409.70"),
            forma_pagamento="cartao_credito",
            quantidade_parcelas=1,
            foto_nf_url="TelhaNorte_12Dez.pdf",
            observacoes=(
                "NFC-e 000046802 Série 63 (TelhaNorte_12Dez.pdf — Nr. Controle 581096): "
                "3x Cuba de Apoio Quadrada c/ Mesa Kohler Taut 1F 41 28696BR (R$ 469,90 un.) no Cartão de Crédito."
            ),
        )
        db.add(comp_telha)
        db.flush()
        apply_nf_split(db, comp_telha, "unico", [{"projeto_id": feminino_id}])
        create_parcelas_for_compra(
            db=db,
            compra_id=comp_telha.id,
            data_compra=comp_telha.data_compra,
            valor_total=1409.70,
            forma_pagamento="cartao_credito",
            condicao_pagamento="parcelado",
            quantidade_parcelas=1,
        )
    elif comp_telha.arquivo_repositorio_path == "04. Rep_NFs/TelhaNorte_12Dez.pdf":
        comp_telha.arquivo_repositorio_path = "04. Rep_NFs/Materiais/TelhaNorte_12Dez.pdf"

    if db.query(ItemCompra).filter_by(compra_id=comp_telha.id).count() == 0:
        aloc_telha = db.query(NfAlocacaoFase).filter_by(compra_id=comp_telha.id).first()
        db.add(
            ItemCompra(
                compra_id=comp_telha.id,
                projeto_id=feminino_id,
                alocacao_id=aloc_telha.id if aloc_telha else None,
                material_id=_mat_id("Cuba", "mat-lou-02"),
                descricao_nf="002445735 CUBA AP QD C MES TAUT 1F 41 28696BR KOHL",
                qtd_comprada=Decimal("3.00"),
                preco_unitario_real=Decimal("469.90"),
            )
        )

    # ------------------------------------------------------------------
    # 4. NF 000190 IGREJA NOVA VIDA.pdf — NF-e 000.000.190 SMA Vidraçaria (14/12/2026) — R$ 950,00
    # ------------------------------------------------------------------
    chave_sma = "35261256105475000105550010000001901012321210"
    comp_sma = (
        db.query(Compra)
        .filter((Compra.id == "compra-sma-190") | (Compra.chave_acesso == chave_sma))
        .first()
    )
    sha_sma = _file_sha256(rep_dir, "NF 000190 IGREJA NOVA VIDA.pdf")
    if not comp_sma:
        comp_sma = Compra(
            id="compra-sma-190",
            cliente_id="cli-icenv",
            projeto_macro_id="macro-icenv-2026",
            projeto_id=pastoral_id,
            fornecedor_id=forn_sma.id,
            numero_nf="000.000.190",
            chave_acesso=chave_sma,
            arquivo_hash_sha256=sha_sma,
            arquivo_repositorio_path="04. Rep_NFs/Materiais/NF 000190 IGREJA NOVA VIDA.pdf",
            tipo_documento="compra",
            data_compra=date(2026, 12, 14),
            valor_total=Decimal("950.00"),
            forma_pagamento="pix",
            quantidade_parcelas=1,
            foto_nf_url="NF 000190 IGREJA NOVA VIDA.pdf",
            observacoes=(
                "DANFE NF-e 000.000.190 Série 1 (NF 000190 IGREJA NOVA VIDA.pdf — SMA Vidraçaria e Serralheria LTDA): "
                "Box de correr frontal 2 folhas incolor 08mm temperado 1200x1900mm para Banheiro Casa Pastoral."
            ),
        )
        db.add(comp_sma)
        db.flush()
        apply_nf_split(db, comp_sma, "unico", [{"projeto_id": pastoral_id}])
        create_parcelas_for_compra(
            db=db,
            compra_id=comp_sma.id,
            data_compra=comp_sma.data_compra,
            valor_total=950.00,
            forma_pagamento="pix",
            condicao_pagamento="a_vista",
            quantidade_parcelas=1,
        )
    elif comp_sma.arquivo_repositorio_path == "04. Rep_NFs/NF 000190 IGREJA NOVA VIDA.pdf":
        comp_sma.arquivo_repositorio_path = "04. Rep_NFs/Materiais/NF 000190 IGREJA NOVA VIDA.pdf"

    if db.query(ItemCompra).filter_by(compra_id=comp_sma.id).count() == 0:
        aloc_sma = db.query(NfAlocacaoFase).filter_by(compra_id=comp_sma.id).first()
        db.add(
            ItemCompra(
                compra_id=comp_sma.id,
                projeto_id=pastoral_id,
                alocacao_id=aloc_sma.id if aloc_sma else None,
                material_id=_mat_id("Box"),
                descricao_nf="VT-BXC-01 BOX DE CORRER FRONTAL 02 FOLHAS INCOLOR 08MM TEMPERADO 1200 X 1900",
                qtd_comprada=Decimal("1.00"),
                preco_unitario_real=Decimal("950.00"),
            )
        )

    # Serviços / NFS-e (Carlinhos, Locabem e Orçamentos) são conciliados em seed_servicos_icenv_completo
    db.commit()


if __name__ == "__main__":
    from app.core.database import SessionLocal

    db = SessionLocal()
    try:
        seed_dezembro_2026_nfs(db)
        print("Ingestao de Dezembro/2026 concluida com sucesso.")
    finally:
        db.close()
