import hashlib
import os
import unicodedata
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.models.entities import (
    Ambiente,
    Cenario,
    Compra,
    CreditoAplicacao,
    CreditoFornecedor,
    Fornecedor,
    ItemCompra,
    ItemProjeto,
    ItemRequisicao,
    Material,
    NfAlocacaoFase,
    ParcelaPagamento,
    PrecoCaptura,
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
    db: Session, nome: str, tipo_parceiro: str = "Geral", especialidade: str = ""
) -> Fornecedor:
    forn = db.query(Fornecedor).filter(Fornecedor.nome.ilike(f"%{nome}%")).first()
    if not forn:
        forn = Fornecedor(
            nome=nome,
            tipo_parceiro=tipo_parceiro,
            especialidade=especialidade,
            status="Homologado",
        )
        db.add(forn)
        db.flush()
    return forn


def _consolidate_duplicate_fornecedores(db: Session) -> None:
    """Unifica fornecedores duplicados (ex.: Telhanorte, Andra, JER, Leroy, Hiper Pedras)."""
    rules = [
        ("Telhanorte", "%telha%norte%", "03.840.986/0010-97"),
        ("Andra Materiais Elétricos", "%andra%", None),
        ("JER Depósito de Mat. Construção", "%jer %", None),
        ("Leroy Merlin", "%leroy%", None),
        ("Hiper Pedras", "%hiper pedras%", None),
    ]
    for canonical_name, pattern, canonical_cnpj in rules:
        matches = (
            db.query(Fornecedor)
            .filter(Fornecedor.nome.ilike(pattern))
            .order_by(Fornecedor.id)
            .all()
        )
        if not matches:
            continue
        keeper = matches[0]
        for dup in matches[1:]:
            if canonical_cnpj and dup.cnpj and not keeper.cnpj:
                keeper.cnpj = dup.cnpj
            db.query(Compra).filter_by(fornecedor_id=dup.id).update({"fornecedor_id": keeper.id})
            db.query(CreditoFornecedor).filter_by(fornecedor_id=dup.id).update({"fornecedor_id": keeper.id})
            db.query(PrecoCaptura).filter_by(fornecedor_id=dup.id).update({"fornecedor_id": keeper.id})
            db.query(ItemRequisicao).filter_by(loja_sugerida_id=dup.id).update({"loja_sugerida_id": keeper.id})
            db.delete(dup)
        db.flush()
        keeper.nome = canonical_name
        if canonical_cnpj and not keeper.cnpj:
            keeper.cnpj = canonical_cnpj
        db.flush()


def seed_novembro_2026_nfs_e_splits(db: Session) -> None:
    """
    Carga idempotente das NFs reais de 04. Rep_NFs (Leroy Out + Novembro/2026),
    incluindo devolução Telhanorte (Controle 005575) e splits entre
    Casa Pastoral (`proj-icenv-pastoral`) e Banheiro Feminino (`proj-icenv-masculino`).
    """
    _consolidate_duplicate_fornecedores(db)
    rep_dir = _resolve_rep_nfs_dir()
    pastoral_id = "proj-icenv-pastoral"
    feminino_id = "proj-icenv-masculino"  # OBRA-02 atualizada para Banheiro Feminino (Opção 2)

    forn_leroy = _get_or_create_fornecedor(db, "Leroy Merlin", "Home Center")
    forn_telha = _get_or_create_fornecedor(db, "Telhanorte", "Home Center")
    forn_zumkeller = _get_or_create_fornecedor(db, "Depósito Zumkeller", "Depósito Local")
    forn_andra = _get_or_create_fornecedor(db, "Andra Materiais Elétricos", "Especializada Elétrica")
    forn_longa = _get_or_create_fornecedor(db, "Longametragem", "Comércio Ferragens")
    forn_pazini = _get_or_create_fornecedor(
        db, "Pazini Madeiras", "Madeireira & Esquadrias", "Portas, batentes, guarnições e ferragens"
    )
    forn_4a = _get_or_create_fornecedor(
        db, "4A Comercial Elétrica", "Especializada Elétrica", "Cabos, aterramento, barramentos e eletrodutos"
    )
    forn_jer = _get_or_create_fornecedor(
        db, "JER Depósito", "Depósito Local", "Básicos, telhas, impermeabilizantes, tintas e hidráulica"
    )

    fallback_mat = db.query(Material).first()
    fallback_mat_id = fallback_mat.id if fallback_mat else "mat-gen-01"

    # Preencher SHA-256 nas compras de outubro que já têm arquivo correspondente em 04. Rep_NFs
    outubro_arquivos = {
        "compra-zumkeller-86007": "Zunkler_10OUT26.pdf",
        "compra-zumkeller-86006": "Zunkler_10OUT26.pdf",
        "compra-longametragem-92041": "92041 - DANFE - IGREJA CRISTA EVANGELICA NOVA VIDA  ICEB.pdf",
        "compra-zumkeller-86653": "Zunkler_16OUT26.pdf",
        "compra-sodimac-1918242567": "Sodimac_18Out.pdf",
        "compra-telhanorte-53813": "Telha Norte_17out.pdf",
        "compra-telhanorte-005576": "Telha Norte_17Out_2.pdf",
        "compra-telhanorte-005578": "Telha Norte_17Out_2.pdf",
    }
    for cid, fname in outubro_arquivos.items():
        c_obj = db.query(Compra).filter_by(id=cid).first()
        if c_obj:
            if not c_obj.cliente_id:
                c_obj.cliente_id = "cli-icenv"
            if not c_obj.projeto_macro_id:
                c_obj.projeto_macro_id = "macro-icenv-2026"
            if not c_obj.arquivo_repositorio_path or c_obj.arquivo_repositorio_path == f"04. Rep_NFs/{fname}":
                c_obj.arquivo_repositorio_path = f"04. Rep_NFs/Materiais/{fname}"
            if not c_obj.arquivo_hash_sha256:
                c_obj.arquivo_hash_sha256 = _file_sha256(rep_dir, fname)
    db.commit()

    registros: List[Dict[str, Any]] = [
        {
            "id": "compra-leroy-60323",
            "fornecedor_id": forn_leroy.id,
            "numero_nf": "NFC-e 60.323",
            "chave_acesso": "35261001438784006308650050000603231466299290",
            "data_compra": date(2026, 10, 18),
            "valor_total": Decimal("152.76"),
            "forma_pagamento": "cartao_credito",
            "condicao_pagamento": "parcelado",
            "quantidade_parcelas": 1,
            "foto_nf_url": "Leroy_18OUT26.pdf",
            "observacoes": "Proteção de obra: 2 bobinas papelão ondulado 120cm x 10m (R$ 104,04) + 2 lonas plásticas 5x4m (R$ 48,72). (Cópia em Leroy_OUT26.pdf).",
            "criterio_split": "unico",
            "alocacoes": [{"projeto_id": pastoral_id, "valor_alocado": 152.76, "percentual_alocado": 100.0}],
            "itens": [
                ("Bobina Papelão Ondulado 120cm x 10m", 2.0, 52.02, pastoral_id),
                ("Lona Plástica Pinte Fácil 5x4m", 2.0, 24.36, pastoral_id),
            ],
        },
        {
            "id": "compra-telhanorte-40956",
            "fornecedor_id": forn_telha.id,
            "numero_nf": "NFC-e 40.956",
            "chave_acesso": "35261103840986001097650590000409561503127820",
            "data_compra": date(2026, 11, 2),
            "valor_total": Decimal("296.60"),
            "forma_pagamento": "cartao_credito",
            "condicao_pagamento": "parcelado",
            "quantidade_parcelas": 1,
            "foto_nf_url": "Telha norte_02Nov.pdf",
            "observacoes": "Massa acrílica Coral 25kg (R$ 229,90), 2 pc espaçador nivelador 1mm Cortag (R$ 51,80) e corante preto 50ml (R$ 14,90).",
            "criterio_split": "unico",
            "alocacoes": [{"projeto_id": pastoral_id, "valor_alocado": 296.60, "percentual_alocado": 100.0}],
            "itens": [
                ("Massa Acrílica Coral Balde 25kg", 1.0, 229.90, pastoral_id),
                ("Espaçador Nivelador 1mm Cortag (50 un)", 2.0, 25.90, pastoral_id),
                ("Corante Base Água Preto 50ml Coral", 1.0, 14.90, pastoral_id),
            ],
        },
        {
            "id": "compra-telhanorte-dev-005575",
            "fornecedor_id": forn_telha.id,
            "numero_nf": "DEV-005575",
            "tipo_documento": "devolucao_credito",
            "compra_origem_id": "compra-telhanorte-005576",
            "data_compra": date(2026, 11, 10),
            "valor_total": Decimal("863.54"),
            "forma_pagamento": "cartao_credito",
            "condicao_pagamento": "a_vista",
            "quantidade_parcelas": 1,
            "foto_nf_url": "TelhaNorte_Devoluçao_10Nov26.pdf",
            "observacoes": "Devolução e crédito em loja referente ao Pedido 160548631 / PED-005576 (Revestimento Fachada Mint).",
            "criterio_split": "unico",
            "alocacoes": [{"projeto_id": pastoral_id, "valor_alocado": 863.54, "percentual_alocado": 100.0}],
            "itens": [
                ("Crédito Devolução Pedido 160548631 (Revestimento Mint)", 1.0, 863.54, pastoral_id),
            ],
        },
        {
            "id": "compra-telhanorte-009223",
            "fornecedor_id": forn_telha.id,
            "numero_nf": "CTRL-009223",
            "data_compra": date(2026, 11, 10),
            "valor_total": Decimal("1058.00"),
            "valor_frete": Decimal("98.55"),
            "forma_pagamento": "cartao_credito",
            "condicao_pagamento": "parcelado",
            "quantidade_parcelas": 1,
            "foto_nf_url": "TelhaNorte_10Nov26.pdf",
            "observacoes": "9,54m² (6 cx) Piso/Pastilha Eliane Java AG Mesh MAT 5x7 (R$ 959,43) + Frete (R$ 98,55). Entregue em 17/11/2026.",
            "criterio_split": "unico",
            "alocacoes": [{"projeto_id": pastoral_id, "valor_alocado": 1058.00, "percentual_alocado": 100.0}],
            "itens": [
                ("Piso/Pastilha Eliane Java AG Mesh MAT 5x7 (9,54m²)", 9.54, 100.57, pastoral_id),
            ],
        },
        {
            "id": "compra-pazini-2366",
            "fornecedor_id": forn_pazini.id,
            "numero_nf": "NF-e 002.366",
            "chave_acesso": "35261156201486000180550010000023661535985943",
            "data_compra": date(2026, 11, 11),
            "valor_total": Decimal("1464.90"),
            "valor_desconto_geral": Decimal("101.10"),
            "forma_pagamento": "cartao_credito",
            "condicao_pagamento": "parcelado",
            "quantidade_parcelas": 1,
            "foto_nf_url": "2366-Igreja Cristã Evangélica Nova Vida.pdf",
            "observacoes": "Porta semi-sólida 0,82m, batente 16x3,5, dobradiças prata fosca, fechadura Arouca WC, 2 jg guarnição 5,0 e espuma Tytan.",
            "criterio_split": "unico",
            "alocacoes": [{"projeto_id": pastoral_id, "valor_alocado": 1464.90, "percentual_alocado": 100.0}],
            "itens": [
                ("Porta Semi Sólida 0,82m Encabeçada", 1.0, 750.00, pastoral_id),
                ("Batente 16 x 3,5 AP-AP", 1.0, 393.00, pastoral_id),
                ("Dobradiça Leve Prata Fosca (jg)", 1.0, 47.90, pastoral_id),
                ("Fechadura Arouca Abitare Palio WC", 1.0, 98.00, pastoral_id),
                ("Guarnição 5,0 AP-AP", 2.0, 68.00, pastoral_id),
                ("Espuma Expansiva Tytan", 1.0, 40.00, pastoral_id),
            ],
        },
        {
            "id": "compra-telhanorte-123564",
            "fornecedor_id": forn_telha.id,
            "numero_nf": "NFC-e 123.564",
            "chave_acesso": "35261103840986001097650500001235649580601210",
            "data_compra": date(2026, 11, 15),
            "valor_total": Decimal("290.60"),
            "forma_pagamento": "cartao_credito",
            "condicao_pagamento": "parcelado",
            "quantidade_parcelas": 1,
            "foto_nf_url": "TelhaNorte_15Nov26.pdf",
            "observacoes": "Esmalte sintético branco Coral 0,8L, seladora base água 0,9L, verniz 0,9L e Sayerraz Sayerlack.",
            "criterio_split": "unico",
            "alocacoes": [{"projeto_id": pastoral_id, "valor_alocado": 290.60, "percentual_alocado": 100.0}],
            "itens": [
                ("Esmalte Sintético Branco Coral 0,8L", 1.0, 109.90, pastoral_id),
                ("Seladora Base Água Transparente 0,9L", 1.0, 82.90, pastoral_id),
                ("Verniz Premium Ext Acet Nat 0,9L", 1.0, 61.90, pastoral_id),
                ("Sayerraz Sayerlack", 1.0, 35.90, pastoral_id),
            ],
        },
        {
            "id": "compra-zumkeller-88896",
            "fornecedor_id": forn_zumkeller.id,
            "numero_nf": "NF-e 88.896",
            "chave_acesso": "35261162328299000165550010000888961788822470",
            "data_compra": date(2026, 11, 17),
            "valor_total": Decimal("1441.46"),
            "valor_frete": Decimal("50.00"),
            "forma_pagamento": "dinheiro",
            "condicao_pagamento": "a_vista",
            "quantidade_parcelas": 1,
            "foto_nf_url": "Zunkeller_17Nov26.pdf",
            "observacoes": "Pedido 27998 — Areia, cimento, tubos/conexões PVC Krona, base Deca 3/4, tinta Suvinil 3,6L, conduíte 25mm e caixas de luz. Split entre CP e BF.",
            "criterio_split": "por_item",
            "itens": [
                ("Areia Média Saco 20kg São Victor (50 sc)", 50.0, 6.06, feminino_id),
                ("Cimento Votoran Todas Obras 50kg CPII (3 sc)", 3.0, 45.90, feminino_id),
                ("Tubulações e Conexões PVC 50/25/40mm + Base Deca 3/4 + Cx Sifonada", 1.0, 586.02, feminino_id),
                ("Tinta Suvinil Acrílico Toque Fosco Branco Neve 3,6L + Rolos + Lixas", 1.0, 193.39, pastoral_id),
                ("Conduíte PVC DN25 25m + Caixas Luz 4x4/4x2", 1.0, 126.55, pastoral_id),
            ],
        },
        {
            "id": "compra-andra-85295",
            "fornecedor_id": forn_andra.id,
            "numero_nf": "NFC-e 85.295",
            "chave_acesso": "35261147674429000390650370000852951629550296",
            "data_compra": date(2026, 11, 18),
            "valor_total": Decimal("2068.81"),
            "forma_pagamento": "cartao_credito",
            "condicao_pagamento": "parcelado",
            "quantidade_parcelas": 1,
            "foto_nf_url": "Andra_18Nov26.pdf",
            "observacoes": "Elétrica compartilhada BF / CP: QDC 12 disjuntores, IDR 4P 63A, disjuntores 16A-63A, conectores Wago e cabos 6,0 / 4,0 / 2,5 / 1,5mm².",
            "criterio_split": "por_item",
            "itens": [
                ("Centro Embutir PVC p/ 12 Disjuntores + Barramentos Terra/Neutro", 1.0, 127.93, pastoral_id),
                ("Disjuntores 1P 20A (2x) + 1P 16A (2x) + Conectores Wago", 1.0, 184.84, pastoral_id),
                ("Cabo Flexível 1,5mm² (200m AZ/PT) + 2,5mm² (100m PT)", 1.0, 586.00, pastoral_id),
                ("Interruptor DR 4P 30mA 63A + Disjuntores 2P 50A/63A/32A (3x)", 1.0, 376.23, feminino_id),
                ("Cabo Flexível 6,0mm² PT (100m) + Cabo 4,0mm² VD (25m)", 1.0, 793.81, feminino_id),
            ],
        },
        {
            "id": "compra-4a-511498",
            "fornecedor_id": forn_4a.id,
            "numero_nf": "NFC-e 511.498",
            "chave_acesso": "35261100485583000104650020005114981016343314",
            "data_compra": date(2026, 11, 21),
            "valor_total": Decimal("504.85"),
            "forma_pagamento": "cartao_credito",
            "condicao_pagamento": "parcelado",
            "quantidade_parcelas": 1,
            "foto_nf_url": "Desp Mat Eletrico_Carlinhos_NF2.jpeg",
            "observacoes": "Elétrica e aterramento (Carlinhos): cabo 10mm² (13m), haste aterramento 2,40m, relé fotocélula, barramento Steck 82F e cabo 2,5mm² (50m).",
            "criterio_split": "unico",
            "alocacoes": [{"projeto_id": feminino_id, "valor_alocado": 504.85, "percentual_alocado": 100.0}],
            "itens": [
                ("Cabo Flex 10mm² Azul SIL (13m) + Haste Aterramento + Conector + Caixa Insp.", 1.0, 203.30, feminino_id),
                ("Barramento Steck 82F + Cabo 2,5mm² (50m) + Conduítes + Fotocélula", 1.0, 301.55, feminino_id),
            ],
        },
        {
            "id": "compra-telhanorte-96570",
            "fornecedor_id": forn_telha.id,
            "numero_nf": "CTRL-640601",
            "chave_acesso": "35261103840986001097650600000965701512051645",
            "data_compra": date(2026, 11, 22),
            "valor_total": Decimal("9400.00"),
            "valor_frete": Decimal("644.61"),
            "forma_pagamento": "cartao_credito",
            "condicao_pagamento": "parcelado",
            "quantidade_parcelas": 1,
            "foto_nf_url": "TelhaNorte_22Nov26.pdf",
            "observacoes": "Banheiro Feminino — Entregue 27/11/2026: Controle 640601 (R$ 9.022,06) + NFC-e 96.570 (R$ 377,94).",
            "criterio_split": "unico",
            "alocacoes": [{"projeto_id": feminino_id, "valor_alocado": 9400.00, "percentual_alocado": 100.0}],
            "itens": [
                ("Porcelanato Portinari Verona SGR Nat 90x90 (16,20m²)", 16.20, 93.47, feminino_id),
                ("Revestimento Parede Incepa Glacial Snow 32x59 (52,00m²)", 52.00, 46.69, feminino_id),
                ("Kit Bacia c/ Caixa Acoplada Celite Elite Branca", 3.00, 1094.70, feminino_id),
                ("Argamassa AC-III Ext Cz Sup Power 20kg Portokoll", 21.00, 34.52, feminino_id),
                ("Rejunte Acrílico Branco 1kg Quartzolit", 5.00, 46.69, feminino_id),
                ("Rejunte Acrílico Cinza Outono 1kg Quartzolit", 2.00, 46.69, feminino_id),
                ("Rejunte Acrílico Palha 1kg Quartzolit", 1.00, 46.69, feminino_id),
                ("Espaçador Nivelador 1,0mm Smart Cor", 2.00, 49.50, feminino_id),
                ("Ralo Linear 70cm Flat Grelha Branca CB", 1.00, 187.05, feminino_id),
                ("Eletroduto Corr. Flex Amarelo DN25 50m Force", 1.00, 65.41, feminino_id),
                ("Junção Esgoto Simples 4x2pol 100x50mm Tigre", 1.00, 29.85, feminino_id),
                ("Fita Crepe 48mmx50m Tekbond (Un. 1)", 1.00, 20.49, feminino_id),
                ("Fita Crepe 48mmx50m Tekbond (Un. 2)", 1.00, 20.50, feminino_id),
                ("Luva Esgoto Primária DN 100", 1.00, 7.95, feminino_id),
                ("Arredondamento Pedido (CTRL-640601)", 1.00, 0.51, feminino_id),
            ],
        },
        {
            "id": "compra-andra-85585",
            "fornecedor_id": forn_andra.id,
            "numero_nf": "NFC-e 85.585",
            "chave_acesso": "35261147674429000390650370000855851551531165",
            "data_compra": date(2026, 11, 23),
            "valor_total": Decimal("370.00"),
            "forma_pagamento": "cartao_credito",
            "condicao_pagamento": "parcelado",
            "quantidade_parcelas": 1,
            "foto_nf_url": "Desp Mat Eletrico_Carlinhos_NF1.jpeg",
            "observacoes": "QDC-BF (Carlinhos): Centro embutir p/ 36 disjuntores DIN, barramento neutro 12 paraf., disjuntores 2P (50A, 40A, 32A) e terminais.",
            "criterio_split": "unico",
            "alocacoes": [{"projeto_id": feminino_id, "valor_alocado": 370.00, "percentual_alocado": 100.0}],
            "itens": [
                ("Centro Embutir PVC p/ 36 Disjuntores DIN + Barramento Neutro", 1.0, 234.00, feminino_id),
                ("Disjuntores 2P (50A, 40A, 32A) + Terminais Pente/Ilhós", 1.0, 136.00, feminino_id),
            ],
        },
        {
            "id": "compra-wagner-longa-9401",
            "fornecedor_id": forn_longa.id,
            "numero_nf": "NFC-e 9401/88658",
            "chave_acesso": "3526110876501000012065001000009401100231891",
            "data_compra": date(2026, 11, 23),
            "valor_total": Decimal("564.10"),
            "forma_pagamento": "dinheiro",
            "condicao_pagamento": "a_vista",
            "quantidade_parcelas": 1,
            "foto_nf_url": "Dep_Mat_Wagner_23Nov26.pdf",
            "observacoes": "Lote Wagner: Borrachas Santana NFC-e 9401 (R$ 163,00), Longametragem NFC-e 88658 (R$ 326,20) e Venda 1794585 (R$ 74,90 débito).",
            "criterio_split": "por_item",
            "itens": [
                ("Borrachas Santana NFC-e 9401: Tubos esgoto 40/50mm, caps e adesivo", 1.0, 163.00, feminino_id),
                ("Longametragem NFC-e 88658: Base reg. gaveta Deca 1.1/2 + conexões PVC", 1.0, 326.20, feminino_id),
                ("Longametragem Venda 1794585: Massa Acrílica Coral 5,7kg", 1.0, 74.90, pastoral_id),
            ],
        },
        {
            "id": "compra-jer-11736",
            "fornecedor_id": forn_jer.id,
            "numero_nf": "NFC-e 11.736",
            "chave_acesso": "3526112407509300018165001000011736100120634",
            "data_compra": date(2026, 11, 27),
            "valor_total": Decimal("1230.00"),
            "forma_pagamento": "dinheiro",
            "condicao_pagamento": "a_vista",
            "quantidade_parcelas": 1,
            "foto_nf_url": "JER Deposito_27Nov.jpeg",
            "observacoes": "30 sc areia, 3 sc cimento, 4 telhas Multilit 2,44x1,10, Vedapren, massa corrida 18L, 3 rejuntes, sifão cromado, engate, válvula lavatório e PU40.",
            "criterio_split": "por_item",
            "itens": [
                ("Sifão Cromado + Engate 40cm + Válvula Lavatório + Rejuntes (3 un)", 1.0, 239.00, pastoral_id),
                ("4 Telhas Multilit 2,44x1,10 + Parafusos + Vedapren + Massa Corrida 18L + PU40", 1.0, 595.00, pastoral_id),
                ("30 sc Areia + 3 sc Cimento + Porta-grelha 10", 1.0, 396.00, feminino_id),
            ],
        },
    ]

    for reg in registros:
        cid = reg["id"]
        c_exist = db.query(Compra).filter_by(id=cid).first()
        fname = reg.get("foto_nf_url")
        sha = _file_sha256(rep_dir, fname)

        if not c_exist:
            c_exist = Compra(
                id=cid,
                cliente_id="cli-icenv",
                projeto_macro_id="macro-icenv-2026",
                projeto_id=None,
                fornecedor_id=reg["fornecedor_id"],
                numero_nf=reg["numero_nf"],
                chave_acesso=reg.get("chave_acesso"),
                arquivo_hash_sha256=sha,
                arquivo_repositorio_path=f"04. Rep_NFs/Materiais/{fname}" if fname else None,
                tipo_documento=reg.get("tipo_documento", "compra"),
                compra_origem_id=reg.get("compra_origem_id"),
                data_compra=reg["data_compra"],
                valor_total=reg["valor_total"],
                valor_frete=reg.get("valor_frete", Decimal("0.00")),
                valor_desconto_geral=reg.get("valor_desconto_geral", Decimal("0.00")),
                forma_pagamento=reg["forma_pagamento"],
                quantidade_parcelas=reg["quantidade_parcelas"],
                foto_nf_url=fname,
                observacoes=reg["observacoes"],
            )
            db.add(c_exist)
            db.flush()

            if reg.get("tipo_documento", "compra") != "devolucao_credito":
                create_parcelas_for_compra(
                    db=db,
                    compra_id=c_exist.id,
                    data_compra=reg["data_compra"],
                    valor_total=float(reg["valor_total"]),
                    forma_pagamento=reg["forma_pagamento"],
                    condicao_pagamento=reg["condicao_pagamento"],
                    quantidade_parcelas=reg["quantidade_parcelas"],
                )

            for desc_it, qtd, v_unit, dest_proj in reg.get("itens", []):
                db.add(
                    ItemCompra(
                        compra_id=c_exist.id,
                        material_id=fallback_mat_id,
                        projeto_id=dest_proj,
                        descricao_nf=desc_it,
                        qtd_comprada=Decimal(str(qtd)),
                        preco_unitario_real=Decimal(str(v_unit)),
                    )
                )
            db.flush()

            apply_nf_split(
                db=db,
                compra=c_exist,
                criterio_split=reg["criterio_split"],
                alocacoes_in=reg.get("alocacoes", []),
            )
        else:
            if not c_exist.arquivo_hash_sha256 and sha:
                c_exist.arquivo_hash_sha256 = sha
            if fname and (not c_exist.arquivo_repositorio_path or c_exist.arquivo_repositorio_path == f"04. Rep_NFs/{fname}"):
                c_exist.arquivo_repositorio_path = f"04. Rep_NFs/Materiais/{fname}"

    # ------------------------------------------------------------------
    # Backfill idempotente dos 37 grupos (88 un) da NFC-e 53.813 (R$ 3.261,79)
    # Permite devolução parcial por item (ex.: Acabamento Reg. Pequeno Docol/Deca C21)
    # ------------------------------------------------------------------
    compra_53813 = db.query(Compra).filter_by(id="compra-telhanorte-53813").first()
    if compra_53813 and db.query(ItemCompra).filter_by(compra_id=compra_53813.id).count() == 0:
        amb_pas = (
            db.query(Ambiente).filter_by(id="amb-pastoral").first()
            or db.query(Ambiente).filter_by(projeto_id=pastoral_id).first()
        )
        cen_pas_ref = db.query(Cenario).filter_by(projeto_id=pastoral_id).first()

        # Garantir Material + ItemProjeto para o Acabamento Reg. Pequeno Docol/Deca C21
        mat_acab_peq = db.query(Material).filter_by(id="mat-lou-acab-reg-pequeno").first()
        if not mat_acab_peq:
            mat_lou_ref = db.query(Material).filter_by(id="mat-lou-01").first()
            mat_acab_peq = Material(
                id="mat-lou-acab-reg-pequeno",
                categoria_id=mat_lou_ref.categoria_id if mat_lou_ref else (fallback_mat.categoria_id if fallback_mat else None),
                descricao='Acabamento para Registro Pequeno Docol/Deca C21 Cromado (1/2" e 3/4")',
                fabricante="Docol / Deca",
                modelo_sku="001470353",
                unidade_venda="un",
                fator_embalagem=Decimal("1.000"),
            )
            db.add(mat_acab_peq)
            db.flush()

        ip_acab_peq = db.query(ItemProjeto).filter_by(id="item-pas-acab-reg-pequeno").first()
        if not ip_acab_peq and cen_pas_ref and amb_pas:
            ip_acab_peq = ItemProjeto(
                id="item-pas-acab-reg-pequeno",
                cenario_id=cen_pas_ref.id,
                ambiente_id=amb_pas.id,
                material_id=mat_acab_peq.id,
                qtd_necessaria_liquida=Decimal("1.00"),
                margem_perda_pct=Decimal("0.00"),
                qtd_calculada_bruta=Decimal("1.00"),
                qtd_embalagem_fechada=1,
                preco_unitario_estimado=Decimal("92.90"),
                status_item="ativo",
            )
            db.add(ip_acab_peq)
            db.flush()

        aloc_53813 = db.query(NfAlocacaoFase).filter_by(compra_id=compra_53813.id, projeto_id=pastoral_id).first()
        aloc_53813_id = aloc_53813.id if aloc_53813 else None

        itens_53813 = [
            (None, "Joelho 90 Sold 3/4 25mm Tigre", 10.0, 1.09, None),
            (None, "Caixa de Luz 4x2 Retangular Am Forcel", 3.0, 1.59, None),
            (None, "Te Sold 3/4 25mm Tigre", 5.0, 1.99, None),
            (None, "Luva Sold 3/4 25mm Tigre", 5.0, 2.29, None),
            (None, "Joelho 90 Esg 1 Pol 40mm Tigre", 5.0, 3.59, None),
            (None, "Joelho 90 Esg 2 Pol 50mm Tigre", 3.0, 3.99, None),
            (None, "Joelho 45 Esg 1 Pol 40mm Tigre", 5.0, 4.19, None),
            (None, "Luva Esg Simples 2 Pol 50mm Tigre", 1.0, 4.39, None),
            (None, "Joelho 45 Esg 2 Pol 50mm Tigre", 3.0, 5.90, None),
            (None, "Joelho 90 Sold 1 Pol 50mm Tigre", 3.0, 6.99, None),
            (None, "Lixa Parede A257 Grão 100 Norton", 4.0, 1.89, None),
            (None, "Joelho 90 Esg 4 Pol 100mm Tigre", 4.0, 7.99, None),
            (None, "Luva Sold 1 Pol 50mm Tigre", 2.0, 8.99, None),
            (None, "Joelho 90 Sold B Latão 25mm x 1/2 Tigre", 10.0, 9.90, None),
            (None, "Bucha Red Sold 1 x 3/4 50x25mm Tigre", 1.0, 11.90, None),
            (None, "Luva Sold B Latão 25mm x 1/2 Tigre", 1.0, 11.99, None),
            (None, "Joelho 45 Esg 4 Pol 100mm Tigre", 4.0, 13.90, None),
            (None, "Te Sold 1 x 3/4 50x25mm Tigre", 1.0, 18.90, None),
            (None, "Te Sold 1 Pol 50mm Tigre", 1.0, 19.90, None),
            (None, "Te Esg 4 Pol 100mm Tigre", 1.0, 19.90, None),
            (None, "Kit Suporte Caixa Octo Laranja 4x4 Tigre", 1.0, 21.90, None),
            (None, "Trincha Simples 2 1/2 R 395 Atlas", 2.0, 21.90, None),
            (None, "Adesivo PVC Frasco 175g Tigre", 1.0, 22.90, None),
            (None, "Rolo Antirrespingo Econômico Atlas", 1.0, 29.90, None),
            (None, "Junção Esg Simp 4x2 Pol 100x50mm Tigre", 2.0, 31.90, None),
            (None, "Corpo Cx Sif 100x100x50mm 3En Tigre", 1.0, 34.90, None),
            (None, "Lâmina Serra Manual 12 KBS12182 Starrett", 1.0, 39.90, None),
            (None, "Base p/ Reg Pressão 3/4 4416 202 Deca", 1.0, 62.90, None),
            (None, "Eletroduto Corr Flex Am5 8DN20 25m Force", 1.0, 68.90, None),
            (None, "Massa Corrida p/ Interior 25kg Suvinil", 1.0, 84.90, None),
            ("item-compra-53813-acab-reg-peq", 'Acabamento para Registro Pequeno Docol/Deca C21 Cromado (1/2" e 3/4")', 1.0, 92.90, ip_acab_peq.id if ip_acab_peq else None),
            (None, 'Acabamento p/ Registro Grande Docol/Deca C21 Cromado (1.1/2")', 1.0, 109.90, None),
            (None, "Base p/ Reg Gaveta 1.1/2 4509 502 Deca", 1.0, 164.90, None),
            (None, "Cabide Chrome Top Docol", 1.0, 194.90, None),
            (None, "Ducha Hig Reg Der Gat Nova Logg Cr Docol", 1.0, 439.90, None),
            (None, "Torneira Lavatório Mesa B Alta 90 Nova Log Cr Docol", 1.0, 579.90, None),
            (None, "Porta Toalhas Bastão Duplo Top Docol", 1.0, 779.90, None),
        ]
        for custom_id, desc_it, qtd_it, v_unit_it, ip_link in itens_53813:
            kwargs_ic: Dict[str, Any] = dict(
                compra_id=compra_53813.id,
                material_id=mat_acab_peq.id if custom_id else fallback_mat_id,
                item_projeto_id=ip_link,
                projeto_id=pastoral_id,
                alocacao_id=aloc_53813_id,
                descricao_nf=desc_it,
                qtd_comprada=Decimal(str(qtd_it)),
                preco_unitario_real=Decimal(str(v_unit_it)),
            )
            if custom_id:
                kwargs_ic["id"] = custom_id
            db.add(ItemCompra(**kwargs_ic))
        db.flush()

    # ------------------------------------------------------------------
    # Backfill idempotente dos itens das demais 7 NFs de Outubro/2026 (04. Rep_NFs)
    # ------------------------------------------------------------------
    def _seed_items_if_empty(
        cid: str,
        rows: List[tuple],
        frete_val: Optional[Decimal] = None,
        status_item_default: str = "ativo",
    ) -> None:
        comp_obj = db.query(Compra).filter_by(id=cid).first()
        if not comp_obj:
            return
        if frete_val is not None and float(comp_obj.valor_frete or 0) == 0.0:
            comp_obj.valor_frete = frete_val
        if db.query(ItemCompra).filter_by(compra_id=cid).count() > 0:
            return
        aloc_ref = db.query(NfAlocacaoFase).filter_by(compra_id=cid, projeto_id=pastoral_id).first()
        aloc_ref_id = aloc_ref.id if aloc_ref else None
        for r in rows:
            desc_r, qtd_r, unit_r = r[0], r[1], r[2]
            qtd_dev_r = r[3] if len(r) > 3 else 0.0
            val_dev_r = r[4] if len(r) > 4 else 0.0
            db.add(
                ItemCompra(
                    compra_id=cid,
                    material_id=fallback_mat_id,
                    projeto_id=pastoral_id,
                    alocacao_id=aloc_ref_id,
                    descricao_nf=desc_r,
                    qtd_comprada=Decimal(str(qtd_r)),
                    preco_unitario_real=Decimal(str(unit_r)),
                    qtd_devolvida=Decimal(str(qtd_dev_r)),
                    valor_devolvido=Decimal(str(val_dev_r)),
                    status_item_compra=status_item_default,
                )
            )
        db.flush()

    _seed_items_if_empty(
        "compra-zumkeller-86007",
        [
            ("Iraja Tinta Pintura Emborrachada Branco Neve Balde 20kg", 1.0, 311.91),
            ("Saco Rafia Entulho 90x60", 20.0, 2.25),
            ("Areia Média Lavada (m³)", 2.0, 290.61),
            ("Pedra Britada Saco 20kg", 35.0, 6.56),
            ("Votoran Cimento Todas Obras 50kg CPII", 15.0, 45.90),
            ("Tijolo Comum Empacotado 10 un (19x9x5)", 4.0, 9.12),
            ("Tábua Pinus 30x3,00m", 4.0, 49.83),
            ("Sarrafo Pinus 2,3x15x3,00m", 5.0, 22.70),
            ("Pontalete Pinus 3m", 3.0, 27.52),
            ("Coluna 4F 3/8 (Encomenda 12m)", 12.0, 59.85),
            ('CA-50 Ferro p/ Constr. 10,0mm 3/8" Dobrado', 3.0, 55.01),
            ("Ferja Arame Recozido 18 Torcido (kg)", 1.0, 18.57),
            ("Gerdau Prego c/ Cab. 18x27 2.1/2x10 (1kg)", 1.0, 20.54),
            ("Tijolo 11,5x14x24 6 Furos", 370.0, 1.64),
            ("Lajota H8 Avulso", 40.0, 2.42),
            ("Viga Treliça H8 Avulso (m)", 12.0, 19.38),
        ],
        frete_val=Decimal("50.00"),
    )

    _seed_items_if_empty(
        "compra-zumkeller-86006",
        [
            ("Ourolux Plafon LED Sobrepor 24W Bivolt 6400K Quadrado", 1.0, 46.45),
        ],
    )

    _seed_items_if_empty(
        "compra-longametragem-92041",
        [
            ("Guaru Tijolo Canaleta Baiano Econômico", 24.0, 2.20),
        ],
    )

    _seed_items_if_empty(
        "compra-zumkeller-86653",
        [
            ("Pedra Britada Saco 20kg", 20.0, 6.28),
            ("Krona Tubo PVC Soldável 50mm (m)", 15.0, 22.94),
            ("Krona Tubo PVC Soldável 25mm (m)", 6.0, 3.41),
            ("Krona Tubo PVC Esgoto Primário 100mm (m)", 6.0, 18.58),
            ("Krona Tubo PVC Esgoto 75mm (m)", 3.0, 19.76),
        ],
        frete_val=Decimal("50.00"),
    )

    _seed_items_if_empty(
        "compra-telhanorte-005576",
        [
            ("Revestimento Fachada Piso Mint 7,5x25cm (PED-005576)", 10.10, 77.62, 10.10, 863.54),
        ],
        frete_val=Decimal("79.54"),
        status_item_default="devolvido",
    )

    _seed_items_if_empty(
        "compra-telhanorte-005578",
        [
            ("Rejunte Acrílico Corda 1kg Quartzolit", 4.0, 37.37),
            ("Porcelanato Eliane Palavcorda AC 90x90 (m²)", 21.87, 145.04),
            ("Argamassa AC-III Ext. Cinza 20kg Quartzolit", 13.0, 37.84),
            ("Espaçador Nivelador 1,0mm Smart Cor", 1.0, 49.53),
            ("Vitrô Basculante 1S 60x80cm Branco VB Topsul", 1.0, 440.02),
            ("Cunha Nivelamento 50 un Cortag", 1.0, 42.04),
            ("Kit Bacia Completo Smart Branco Celite", 1.0, 1404.53),
            ("Cuba Apoio Ica1 Redonda 38x38cm Icasa", 1.0, 346.38),
        ],
        frete_val=Decimal("540.34"),
    )

    _seed_items_if_empty(
        "compra-sodimac-1918242567",
        [
            ("Veneziana 6 Folhas 2 Fixas Vidro Liso Branco 150x100 CRV Portas", 2.0, 1949.00),
        ],
        frete_val=Decimal("366.41"),
    )

    # ------------------------------------------------------------------
    # Correção 1: PED-005578 (Telha Norte_17Out_2.pdf pág. 2 -> R$ 6.636,46)
    # ------------------------------------------------------------------
    comp_5578 = db.query(Compra).filter_by(id="compra-telhanorte-005578").first()
    if comp_5578:
        if abs(float(comp_5578.valor_total or 0) - 6536.46) < 0.02:
            comp_5578.valor_total = Decimal("6636.46")
        comp_5578.valor_frete = Decimal("540.34")
        allocs_5578 = db.query(NfAlocacaoFase).filter_by(compra_id=comp_5578.id).all()
        if len(allocs_5578) == 1 and abs(float(allocs_5578[0].valor_alocado or 0) - float(comp_5578.valor_total or 0)) > 0.02:
            allocs_5578[0].valor_alocado = comp_5578.valor_total
        parcs_5578 = db.query(ParcelaPagamento).filter_by(compra_id=comp_5578.id).all()
        if len(parcs_5578) == 1 and abs(float(parcs_5578[0].valor_parcela or 0) - float(comp_5578.valor_total or 0)) > 0.02:
            parcs_5578[0].valor_parcela = comp_5578.valor_total

    # ------------------------------------------------------------------
    # Correção 2: NFC-e 000097222 (TelhaNorte_28Nov.pdf — R$ 1.051,00)
    # Todos os 12 itens em qtd 1,00, unitário exato do PDF, e pagamento:
    # R$ 289,10 Crédito Loja (incl. R$ 92,90 C21) + R$ 761,90 Cartão Crédito
    # ------------------------------------------------------------------
    itens_97222_pdf = [
        ("MD SAIDA DE FIO 2 PECAS BR FO LUNARE UP", 7.39),
        ("PL COM SUP 4X2 2 POS SEP BR FO LUNARE UP", 11.90),
        ("PL COM SUP 4X2 1 POSTO BR FO LUNARE UP", 11.90),
        ("PL COM SUP 4X2 1 POSTO BR FO LUNARE UP", 11.90),
        ("MOD INTERR SIMP 10A 250V BR FO LUNARE UP", 18.90),
        ("MOD TOMA 2P T 20A250V BR FOSCO LUNARE UP", 25.90),
        ("CJ INTERR PARAL 10A 250V BR FO LUNARE UP", 27.90),
        ("PAINEL LED TECH SLIM", 41.90),
        ("ACAB P REG 1 2 3 4 1 CR 4900 C21 PQ DECA", 83.61),
        ("RALO PREM LINEAR 5X50 INOX ESTRELA", 169.90),
        ("AQUECEDOR VERSATIL 220V 5500W LORENZ", 299.90),
        ("CHUV INTENSE WHITE 220V 7800W FAME", 339.90),
    ]
    comp_97222 = (
        db.query(Compra)
        .filter((Compra.numero_nf == "000097222") | (Compra.id == "compra-telhanorte-97222"))
        .first()
    )
    sha_28nov = _file_sha256(rep_dir, "TelhaNorte_28Nov.pdf")
    if not comp_97222:
        comp_97222 = Compra(
            id="compra-telhanorte-97222",
            cliente_id="cli-icenv",
            projeto_macro_id="macro-icenv-2026",
            projeto_id=pastoral_id,
            fornecedor_id=forn_telha.id,
            numero_nf="000097222",
            chave_acesso="35261103840986001097650600000972221411878219",
            arquivo_hash_sha256=sha_28nov,
            arquivo_repositorio_path="04. Rep_NFs/Materiais/TelhaNorte_28Nov.pdf",
            tipo_documento="compra",
            data_compra=date(2026, 11, 28),
            valor_total=Decimal("1051.00"),
            forma_pagamento="cartao_credito",
            quantidade_parcelas=1,
            credito_utilizado=Decimal("289.10"),
            foto_nf_url="TelhaNorte_28Nov.pdf",
            observacoes="NFC-e 000097222 (TelhaNorte_28Nov.pdf): 12 itens (qtd 1 cada). Crédito Loja R$ 289,10 + Cartão Crédito R$ 761,90.",
        )
        db.add(comp_97222)
        db.flush()
        apply_nf_split(db, comp_97222, "unico", [{"projeto_id": pastoral_id}])
        create_parcelas_for_compra(
            db=db,
            compra_id=comp_97222.id,
            data_compra=comp_97222.data_compra,
            valor_total=761.90,
            forma_pagamento="cartao_credito",
            condicao_pagamento="parcelado",
            quantidade_parcelas=1,
        )
    else:
        if not comp_97222.foto_nf_url:
            comp_97222.foto_nf_url = "TelhaNorte_28Nov.pdf"
        if not comp_97222.arquivo_repositorio_path or comp_97222.arquivo_repositorio_path == "04. Rep_NFs/TelhaNorte_28Nov.pdf":
            comp_97222.arquivo_repositorio_path = "04. Rep_NFs/Materiais/TelhaNorte_28Nov.pdf"
        if not comp_97222.arquivo_hash_sha256 and sha_28nov:
            comp_97222.arquivo_hash_sha256 = sha_28nov

    itens_exist_97222 = db.query(ItemCompra).filter_by(compra_id=comp_97222.id).all()
    if len(itens_exist_97222) == 0:
        aloc_97222 = db.query(NfAlocacaoFase).filter_by(compra_id=comp_97222.id).first()
        for desc_p, price_p in itens_97222_pdf:
            db.add(
                ItemCompra(
                    compra_id=comp_97222.id,
                    material_id=fallback_mat_id,
                    projeto_id=pastoral_id,
                    alocacao_id=aloc_97222.id if aloc_97222 else None,
                    descricao_nf=desc_p,
                    qtd_comprada=Decimal("1.00"),
                    preco_unitario_real=Decimal(str(price_p)),
                )
            )
        db.flush()
    else:
        soma_atual_97222 = sum(float(ic.qtd_comprada or 0) * float(ic.preco_unitario_real or 0) for ic in itens_exist_97222)
        if abs(soma_atual_97222 - 1051.00) > 0.05:
            restantes_pdf = list(itens_97222_pdf)
            for ic in itens_exist_97222:
                ic_desc = (ic.descricao_nf or "").strip().upper()
                match_idx = next(
                    (idx for idx, (d, _) in enumerate(restantes_pdf) if d.upper() == ic_desc),
                    None,
                )
                if match_idx is not None:
                    _, price_p = restantes_pdf.pop(match_idx)
                    ic.qtd_comprada = Decimal("1.00")
                    ic.preco_unitario_real = Decimal(str(price_p))

    # Reconciliar Crédito Loja R$ 289,10 (incl. crédito C21 R$ 92,90 se disponível) + Cartão R$ 761,90
    if float(comp_97222.credito_utilizado or 0) < 289.09:
        cred_c21 = (
            db.query(CreditoFornecedor)
            .filter(
                CreditoFornecedor.cliente_id == "cli-icenv",
                CreditoFornecedor.compra_origem_id == "compra-telhanorte-53813",
                CreditoFornecedor.saldo_disponivel > 0,
            )
            .first()
        )
        if cred_c21:
            usar_val = min(float(cred_c21.saldo_disponivel), 289.10)
            db.add(
                CreditoAplicacao(
                    credito_id=cred_c21.id,
                    compra_destino_id=comp_97222.id,
                    valor_aplicado=Decimal(str(round(usar_val, 2))),
                    data_aplicacao=comp_97222.data_compra or date(2026, 11, 28),
                )
            )
            cred_c21.valor_utilizado = Decimal(str(round(float(cred_c21.valor_utilizado or 0) + usar_val, 2)))
            cred_c21.saldo_disponivel = Decimal("0.00")
            cred_c21.status = "utilizado"
        comp_97222.credito_utilizado = Decimal("289.10")
        comp_97222.observacoes = (
            "NFC-e 000097222 (TelhaNorte_28Nov.pdf): 12 itens (qtd 1 cada). "
            "Crédito Loja R$ 289,10 (incl. R$ 92,90 C21) + Cartão Crédito R$ 761,90."
        )
        parcs_97222 = db.query(ParcelaPagamento).filter_by(compra_id=comp_97222.id).all()
        soma_parcs_97222 = sum(float(p.valor_parcela or 0) for p in parcs_97222)
        if abs(soma_parcs_97222 - 761.90) > 0.02:
            db.query(ParcelaPagamento).filter_by(compra_id=comp_97222.id).delete()
            create_parcelas_for_compra(
                db=db,
                compra_id=comp_97222.id,
                data_compra=comp_97222.data_compra,
                valor_total=761.90,
                forma_pagamento=comp_97222.forma_pagamento or "cartao_credito",
                condicao_pagamento="parcelado",
                quantidade_parcelas=max(1, int(comp_97222.quantidade_parcelas or 1)),
            )

    # ------------------------------------------------------------------
    # Reconciliação idempotente do caso real ICENV:
    # Telhanorte PED-005576 (Mint R$ 863,54) -> DEV-005575 (Crédito R$ 863,54)
    # -> CTRL-009223 (Pastilha Eliane Java R$ 1.058,00 = R$ 863,54 crédito + R$ 194,46 caixa)
    # ------------------------------------------------------------------
    compra_mint = db.query(Compra).filter_by(id="compra-telhanorte-005576").first()
    if compra_mint:
        compra_mint.status_fiscal = "devolvida_credito"

    compra_dev = db.query(Compra).filter_by(id="compra-telhanorte-dev-005575").first()
    if compra_dev:
        compra_dev.tipo_documento = "devolucao_credito"
        compra_dev.compra_origem_id = "compra-telhanorte-005576"
        compra_dev.status_fiscal = "ativa"
        db.query(ParcelaPagamento).filter_by(compra_id=compra_dev.id).delete()

    cred_telha = db.query(CreditoFornecedor).filter_by(id="cred-telhanorte-005575").first()
    if not cred_telha and compra_mint:
        cred_telha = CreditoFornecedor(
            id="cred-telhanorte-005575",
            cliente_id="cli-icenv",
            fornecedor_id=forn_telha.id,
            projeto_origem_id=pastoral_id,
            compra_origem_id="compra-telhanorte-005576",
            compra_devolucao_id="compra-telhanorte-dev-005575",
            valor_total=Decimal("863.54"),
            valor_utilizado=Decimal("863.54"),
            saldo_disponivel=Decimal("0.00"),
            status="utilizado",
            observacoes=(
                "Crédito DEV-005575 gerado pela devolução do PED-005576 (Revestimento Fachada Mint) "
                "e abatido integralmente no Controle 009223 (Pastilha Eliane Java)."
            ),
        )
        db.add(cred_telha)
        db.flush()

    compra_java = db.query(Compra).filter_by(id="compra-telhanorte-009223").first()
    if compra_java and cred_telha:
        apl_exist = db.query(CreditoAplicacao).filter_by(id="cred-apl-005575-009223").first()
        if not apl_exist:
            db.add(
                CreditoAplicacao(
                    id="cred-apl-005575-009223",
                    credito_id=cred_telha.id,
                    compra_destino_id=compra_java.id,
                    valor_aplicado=Decimal("863.54"),
                )
            )
        compra_java.credito_utilizado = Decimal("863.54")
        parcelas_java = db.query(ParcelaPagamento).filter_by(compra_id=compra_java.id).all()
        soma_parcelas_java = sum(float(p.valor_parcela or 0) for p in parcelas_java)
        if abs(soma_parcelas_java - 194.46) > 0.02:
            db.query(ParcelaPagamento).filter_by(compra_id=compra_java.id).delete()
            create_parcelas_for_compra(
                db=db,
                compra_id=compra_java.id,
                data_compra=compra_java.data_compra,
                valor_total=194.46,
                forma_pagamento=compra_java.forma_pagamento or "cartao_credito",
                condicao_pagamento="parcelado",
                quantidade_parcelas=max(1, int(compra_java.quantidade_parcelas or 1)),
            )

    # WBS Casa Pastoral: marcar Mint como substituído e garantir Pastilha Eliane Java ativa
    cen_pastoral = db.query(Cenario).filter_by(projeto_id=pastoral_id).first()
    amb_ext = (
        db.query(Ambiente).filter_by(id="amb-externa-pastoral").first()
        or db.query(Ambiente).filter_by(projeto_id=pastoral_id).first()
    )
    if cen_pastoral:
        mint_items = (
            db.query(ItemProjeto)
            .join(Material, ItemProjeto.material_id == Material.id)
            .filter(
                ItemProjeto.cenario_id == cen_pastoral.id,
                Material.descricao.ilike("%Mint%"),
            )
            .all()
        )
        for mi in mint_items:
            mi.status_item = "substituido"
            mi.motivo_devolucao = (
                "Devolvido conforme Controle Telhanorte 005575; "
                "substituído por Piso/Pastilha Eliane Java AG Mesh 5x7 (CTRL-009223)"
            )

        mat_java = db.query(Material).filter_by(id="mat-rev-pastilha-java").first()
        if not mat_java:
            mat_rev_ref = db.query(Material).filter_by(id="mat-rev-01").first()
            mat_java = Material(
                id="mat-rev-pastilha-java",
                categoria_id=mat_rev_ref.categoria_id if mat_rev_ref else (fallback_mat.categoria_id if fallback_mat else None),
                descricao="Piso/Pastilha Eliane Java AG Mesh MAT 5x7",
                fabricante="Eliane",
                modelo_sku="CTRL-009223",
                unidade_venda="m²",
                fator_embalagem=Decimal("1.590"),
            )
            db.add(mat_java)
            db.flush()

        java_item = db.query(ItemProjeto).filter_by(id="item-pas-pastilha-eliane-java").first()
        if not java_item and amb_ext:
            db.add(
                ItemProjeto(
                    id="item-pas-pastilha-eliane-java",
                    cenario_id=cen_pastoral.id,
                    ambiente_id=amb_ext.id,
                    material_id=mat_java.id,
                    qtd_necessaria_liquida=Decimal("9.54"),
                    margem_perda_pct=Decimal("0.00"),
                    qtd_calculada_bruta=Decimal("9.54"),
                    qtd_embalagem_fechada=6,
                    preco_unitario_estimado=Decimal("100.57"),
                    status_item="ativo",
                    substitui_item_id=mint_items[0].id if mint_items else None,
                    motivo_devolucao=None,
                )
            )

    # ------------------------------------------------------------------
    # Ingestão idempotente: NFC-e 000126039 (TelhaNorte_02Dez.pdf — R$ 472,90)
    # 11 itens (qtd 1,00 cada): Crédito Loja R$ 209,41 + Cartão Crédito R$ 263,49
    # Alocação: OBRA-02 Banheiro Feminino (rejuntes Portokoll e grelhas inox)
    # ------------------------------------------------------------------
    itens_126039_pdf = [
        ("PORTA GRELHA RD PRATA 150MM TIGRE", 28.90),
        ("REJ ACRILICO BRANCO 1KG PORTOKOLL", 39.90),
        ("REJ ACRILICO BRANCO 1KG PORTOKOLL", 39.90),
        ("REJ ACRILICO CINZA ARTICO 1K PORTOKOLL", 39.90),
        ("REJ ACRILICO BRANCO 1KG PORTOKOLL", 39.90),
        ("REJ ACRILICO BRANCO 1KG PORTOKOLL", 39.90),
        ("REJ ACRILICO BRANCO 1KG PORTOKOLL", 39.90),
        ("REJ ACRILICO CINZA ARTICO 1K PORTOKOLL", 39.90),
        ("GREL INOX RED 100MM C FECHAMENTO ESTEVES", 39.90),
        ("GREL INOX RED 100MM C FECHAMENTO ESTEVES", 39.90),
        ("GRELHA REDONDA PR INOX 150MM TIGRE", 84.90),
    ]
    comp_126039 = (
        db.query(Compra)
        .filter((Compra.numero_nf == "000126039") | (Compra.id == "compra-telhanorte-126039"))
        .first()
    )
    sha_02dez = _file_sha256(rep_dir, "TelhaNorte_02Dez.pdf")
    if not comp_126039:
        comp_126039 = Compra(
            id="compra-telhanorte-126039",
            cliente_id="cli-icenv",
            projeto_macro_id="macro-icenv-2026",
            projeto_id=feminino_id,
            fornecedor_id=forn_telha.id,
            numero_nf="000126039",
            chave_acesso="35261203840986001097650500001260391176227591",
            arquivo_hash_sha256=sha_02dez,
            arquivo_repositorio_path="04. Rep_NFs/Materiais/TelhaNorte_02Dez.pdf",
            tipo_documento="compra",
            data_compra=date(2026, 12, 2),
            valor_total=Decimal("472.90"),
            forma_pagamento="cartao_credito",
            quantidade_parcelas=1,
            credito_utilizado=Decimal("209.41"),
            foto_nf_url="TelhaNorte_02Dez.pdf",
            observacoes=(
                "NFC-e 000126039 Série 50 (TelhaNorte_02Dez.pdf — Nr. Controle 031256): "
                "11 itens (qtd 1,00 cada). Crédito Loja R$ 209,41 + Cartão Crédito R$ 263,49."
            ),
        )
        db.add(comp_126039)
        db.flush()
        apply_nf_split(db, comp_126039, "unico", [{"projeto_id": feminino_id}])
        create_parcelas_for_compra(
            db=db,
            compra_id=comp_126039.id,
            data_compra=comp_126039.data_compra,
            valor_total=263.49,
            forma_pagamento="cartao_credito",
            condicao_pagamento="parcelado",
            quantidade_parcelas=1,
        )
    else:
        if not comp_126039.foto_nf_url:
            comp_126039.foto_nf_url = "TelhaNorte_02Dez.pdf"
        if not comp_126039.arquivo_repositorio_path or comp_126039.arquivo_repositorio_path == "04. Rep_NFs/TelhaNorte_02Dez.pdf":
            comp_126039.arquivo_repositorio_path = "04. Rep_NFs/Materiais/TelhaNorte_02Dez.pdf"
        if sha_02dez and comp_126039.arquivo_hash_sha256 != sha_02dez:
            comp_126039.arquivo_hash_sha256 = sha_02dez

    itens_exist_126039 = db.query(ItemCompra).filter_by(compra_id=comp_126039.id).all()
    if len(itens_exist_126039) == 0:
        aloc_126039 = db.query(NfAlocacaoFase).filter_by(compra_id=comp_126039.id).first()
        for desc_p, price_p in itens_126039_pdf:
            mat_match = (
                db.query(Material).filter(Material.descricao.ilike(f"%{desc_p[:20]}%")).first()
                or fallback_mat
            )
            db.add(
                ItemCompra(
                    compra_id=comp_126039.id,
                    projeto_id=feminino_id,
                    alocacao_id=aloc_126039.id if aloc_126039 else None,
                    material_id=mat_match.id if mat_match else "mat-gen-01",
                    descricao_nf=desc_p,
                    qtd_comprada=Decimal("1.00"),
                    preco_unitario_real=Decimal(str(price_p)),
                )
            )

    # ------------------------------------------------------------------
    # Correção idempotente: desmembrar itens agrupados de CTRL-640601 / NFC-e 96.570
    # (TelhaNorte_22Nov26.pdf — R$ 9.400,00 = R$ 8.755,39 itens + R$ 644,61 frete)
    # ------------------------------------------------------------------
    comp_96570 = db.query(Compra).filter_by(id="compra-telhanorte-96570").first()
    if comp_96570:
        itens_96570 = db.query(ItemCompra).filter_by(compra_id=comp_96570.id).all()
        tem_dev_96570 = any(float(it.qtd_devolvida or 0) > 0 for it in itens_96570)
        if len(itens_96570) < 10 and not tem_dev_96570:
            db.query(ItemCompra).filter_by(compra_id=comp_96570.id).delete()
            aloc_96570 = db.query(NfAlocacaoFase).filter_by(compra_id=comp_96570.id).first()
            itens_96570_pdf = [
                ("Porcelanato Portinari Verona SGR Nat 90x90 (16,20m²)", Decimal("16.20"), Decimal("93.47")),
                ("Revestimento Parede Incepa Glacial Snow 32x59 (52,00m²)", Decimal("52.00"), Decimal("46.69")),
                ("Kit Bacia c/ Caixa Acoplada Celite Elite Branca", Decimal("3.00"), Decimal("1094.70")),
                ("Argamassa AC-III Ext Cz Sup Power 20kg Portokoll", Decimal("21.00"), Decimal("34.52")),
                ("Rejunte Acrílico Branco 1kg Quartzolit", Decimal("5.00"), Decimal("46.69")),
                ("Rejunte Acrílico Cinza Outono 1kg Quartzolit", Decimal("2.00"), Decimal("46.69")),
                ("Rejunte Acrílico Palha 1kg Quartzolit", Decimal("1.00"), Decimal("46.69")),
                ("Espaçador Nivelador 1,0mm Smart Cor", Decimal("2.00"), Decimal("49.50")),
                ("Ralo Linear 70cm Flat Grelha Branca CB", Decimal("1.00"), Decimal("187.05")),
                ("Eletroduto Corr. Flex Amarelo DN25 50m Force", Decimal("1.00"), Decimal("65.41")),
                ("Junção Esgoto Simples 4x2pol 100x50mm Tigre", Decimal("1.00"), Decimal("29.85")),
                ("Fita Crepe 48mmx50m Tekbond (Un. 1)", Decimal("1.00"), Decimal("20.49")),
                ("Fita Crepe 48mmx50m Tekbond (Un. 2)", Decimal("1.00"), Decimal("20.50")),
                ("Luva Esgoto Primária DN 100", Decimal("1.00"), Decimal("7.95")),
                ("Arredondamento Pedido (CTRL-640601)", Decimal("1.00"), Decimal("0.51")),
            ]
            for desc_p, q_p, p_p in itens_96570_pdf:
                mat_m = (
                    db.query(Material).filter(Material.descricao.ilike(f"%{desc_p[:20]}%")).first()
                    or fallback_mat
                )
                db.add(
                    ItemCompra(
                        compra_id=comp_96570.id,
                        projeto_id=feminino_id,
                        alocacao_id=aloc_96570.id if aloc_96570 else None,
                        material_id=mat_m.id if mat_m else "mat-gen-01",
                        descricao_nf=desc_p,
                        qtd_comprada=q_p,
                        preco_unitario_real=p_p,
                    )
                )

    # ------------------------------------------------------------------
    # Ingestão idempotente: Controle 031255 (Pedido de Entrega — lado direito de TelhaNorte_02Dez.pdf)
    # 4,16 m² Revestimento Incepa Glacial Snow 32x59 (R$ 194,23) + Frete (R$ 71,00) = R$ 265,23
    # ------------------------------------------------------------------
    comp_031255 = (
        db.query(Compra)
        .filter((Compra.numero_nf == "CTRL-031255") | (Compra.id == "compra-telhanorte-031255"))
        .first()
    )
    if not comp_031255:
        comp_031255 = Compra(
            id="compra-telhanorte-031255",
            cliente_id="cli-icenv",
            projeto_macro_id="macro-icenv-2026",
            projeto_id=feminino_id,
            fornecedor_id=forn_telha.id,
            numero_nf="CTRL-031255",
            arquivo_repositorio_path="04. Rep_NFs/Materiais/TelhaNorte_02Dez.pdf",
            tipo_documento="compra",
            data_compra=date(2026, 12, 2),
            valor_total=Decimal("265.23"),
            valor_frete=Decimal("71.00"),
            forma_pagamento="cartao_credito",
            quantidade_parcelas=1,
            foto_nf_url="TelhaNorte_02Dez.pdf",
            observacoes=(
                "Controle 031255 / DAV0160795912 (TelhaNorte_02Dez.pdf — Entrega 10/12/2026): "
                "4,16 m² Revestimento Incepa Glacial Snow 32x59 (R$ 194,23) + Frete (R$ 71,00)."
            ),
        )
        db.add(comp_031255)
        db.flush()
        apply_nf_split(db, comp_031255, "unico", [{"projeto_id": feminino_id}])
        create_parcelas_for_compra(
            db=db,
            compra_id=comp_031255.id,
            data_compra=comp_031255.data_compra,
            valor_total=265.23,
            forma_pagamento="cartao_credito",
            condicao_pagamento="parcelado",
            quantidade_parcelas=1,
        )

    if db.query(ItemCompra).filter_by(compra_id=comp_031255.id).count() == 0:
        aloc_031255 = db.query(NfAlocacaoFase).filter_by(compra_id=comp_031255.id).first()
        mat_snow = (
            db.query(Material).filter(Material.descricao.ilike("%Glacial Snow%")).first()
            or fallback_mat
        )
        db.add(
            ItemCompra(
                compra_id=comp_031255.id,
                projeto_id=feminino_id,
                alocacao_id=aloc_031255.id if aloc_031255 else None,
                material_id=mat_snow.id if mat_snow else "mat-gen-01",
                descricao_nf="REV GLAC SNOW ACET RET32X59 2.08M2 INCEPA",
                qtd_comprada=Decimal("4.16"),
                preco_unitario_real=Decimal("46.69"),
            )
        )

    # ------------------------------------------------------------------
    # Backfill idempotente: corrigir item único com unitário 0,00 quando Compra > 0
    # (ex.: NFs Locabem 8 e 35 de R$ 500,00 cada)
    # ------------------------------------------------------------------
    for comp_chk in db.query(Compra).filter(Compra.valor_total > 0).all():
        its_chk = db.query(ItemCompra).filter_by(compra_id=comp_chk.id).all()
        if len(its_chk) == 1 and float(its_chk[0].preco_unitario_real or 0) == 0:
            qtd_it = float(its_chk[0].qtd_comprada or 1) or 1.0
            base_liq = max(
                0.0,
                float(comp_chk.valor_total or 0)
                - float(comp_chk.valor_frete or 0)
                + float(comp_chk.valor_desconto_geral or 0),
            )
            its_chk[0].preco_unitario_real = Decimal(str(round(base_liq / qtd_it, 2)))

    db.commit()
