import os
import json
import logging
from datetime import date, timedelta
from sqlalchemy.orm import Session
from app.models.entities import (
    Usuario,
    Fornecedor,
    Categoria,
    Material,
    PrecoCaptura,
    Cliente,
    ProjetoMacro,
    Projeto,
    PlantaProjeto,
    VersaoPlanta,
    Ambiente,
    Cenario,
    EtapaObra,
    ServicoMaoObra,
    Compra,
    ParcelaPagamento,
    ItemCompra,
)

logger = logging.getLogger(__name__)


def get_data_dir():
    if os.path.exists("/data/seed_fornecedores.json"):
        return "/data"
    return os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../../data"))


def run_seeds(db: Session):
    data_dir = get_data_dir()
    logger.info(f"Iniciando rotina de seeds a partir de: {data_dir}")

    # 1. Seed de Usuários Padrão (RBAC)
    usuarios_padrao = [
        {"nome": "Sandro Gestor", "email": "sandro@sistemaobras.local", "papel": "gestor", "cargo": "Engenheiro / Gestor Geral"},
        {"nome": "Arquiteto Especificador", "email": "arquiteto@sistemaobras.local", "papel": "arquiteto", "cargo": "Arquiteto Titular"},
        {"nome": "Wagner (Mestre de Obras)", "telefone": "11999999999", "papel": "mestre_obras", "cargo": "Empreiteiro Geral"},
        {"nome": "Comissão de Obras ICENV", "email": "conselho@icenv.local", "papel": "cliente", "cargo": "Diretoria Institucional"},
    ]
    for u_data in usuarios_padrao:
        existente = db.query(Usuario).filter_by(nome=u_data["nome"]).first()
        if not existente:
            novo_u = Usuario(
                nome=u_data["nome"],
                email=u_data.get("email"),
                telefone=u_data.get("telefone"),
                papel=u_data["papel"],
                cargo=u_data["cargo"],
                permissao="admin" if u_data["papel"] == "gestor" else "operador",
            )
            db.add(novo_u)
    db.commit()
    logger.info("Seed de Usuários e Perfis RBAC aplicado.")

    # 2. Seed de Fornecedores Homologados
    fornecedores_path = os.path.join(data_dir, "seed_fornecedores.json")
    if os.path.exists(fornecedores_path):
        with open(fornecedores_path, "r", encoding="utf-8-sig") as f:
            fornecedores_data = json.load(f)
            for item in fornecedores_data:
                existente = (
                    db.query(Fornecedor)
                    .filter((Fornecedor.id == item.get("id")) | (Fornecedor.nome.ilike(f"%{item['nome'][:10]}%")))
                    .first()
                )
                if not existente:
                    novo = Fornecedor(
                        nome=item["nome"],
                        tipo_parceiro=item.get("tipo_parceiro"),
                        especialidade=item.get("especialidade"),
                        historico_compras_2024=item.get("historico_compras_2024", 0.0),
                        status=item.get("status", "Homologado"),
                    )
                    db.add(novo)
                else:
                    if item.get("historico_compras_2024") is not None:
                        existente.historico_compras_2024 = item["historico_compras_2024"]
            db.commit()
            logger.info("Seed de Fornecedores aplicado com sucesso.")

    # 3. Seed de Taxonomia de Materiais
    from app.services.taxonomia_service import ensure_taxonomia_canonica, resolve_classe
    ensure_taxonomia_canonica(db)
    db.commit()

    taxonomia_path = os.path.join(data_dir, "seed_taxonomia.json")
    if os.path.exists(taxonomia_path):
        with open(taxonomia_path, "r", encoding="utf-8-sig") as f:
            taxonomia_data = json.load(f)
            for classe_item in taxonomia_data:
                classe_obj = resolve_classe(db, classe_nome=classe_item["classe"], fallback_diversos=True)
                classe_nome = classe_obj.nome if classe_obj else classe_item["classe"]
                for subitem in classe_item["itens"]:
                    tipo_nome = subitem["tipo"]
                    existente = (
                        db.query(Categoria)
                        .filter_by(classe=classe_nome, tipo=tipo_nome)
                        .first()
                    )
                    if not existente:
                        nova_cat = Categoria(
                            classe_id=classe_obj.id if classe_obj else None,
                            classe=classe_nome,
                            tipo=tipo_nome,
                            unidade_padrao=subitem.get("unidade_padrao", "un"),
                            fator_embalagem_padrao=subitem.get("fator_embalagem", 1.0),
                        )
                        db.add(nova_cat)
            db.commit()
            logger.info("Seed de Taxonomia aplicado com sucesso.")

    # 4. Hidratação Completa e Canônica de Projetos (Pastoral, Masculino e 2024 Benchmarking)
    from app.db.seed_projetos_completo import seed_projetos_e_dados_completos
    seed_projetos_e_dados_completos(db)

    # 5. Seed de Cliente & Projeto Agrupador (Hierarquia Cliente -> Projeto -> Obras)
    cli_icenv = db.query(Cliente).filter_by(id="cli-icenv").first()
    if not cli_icenv:
        cli_icenv = Cliente(
            id="cli-icenv",
            nome="Igreja Cristã Evangélica Nova Vida (ICENV)",
            tipo="Institucional",
            cidade="São Paulo - SP",
            contato_nome="Diretoria & Administração ICENV",
            observacoes="Cliente institucional com programa de reformas sanitárias e ampliação predial.",
        )
        db.add(cli_icenv)
        db.commit()

    macro_2026 = db.query(ProjetoMacro).filter_by(id="macro-icenv-2026").first()
    if not macro_2026:
        macro_2026 = ProjetoMacro(
            id="macro-icenv-2026",
            cliente_id="cli-icenv",
            nome="Reforma & Expansão Sanitária ICENV 2026",
            descricao="Programa integrado de modernização hidráulica, elétrica e acabamentos da Casa Pastoral e Bloco Sanitário.",
            status="Em Andamento",
        )
        db.add(macro_2026)
        db.commit()

    obra_defaults = {
        "proj-icenv-pastoral": {
            "codigo_obra": "OBRA-01",
            "tipo_obra": "Reforma Sanitária & Alvenaria",
            "endereco_obra": "Casa Pastoral — Complexo ICENV",
            "responsavel_tecnico": "Sandro Almeida",
            "mestre_obra": "Wagner",
            "regime_contratacao": "Empreitada Mão de Obra + Compra Direta",
            "area_total_m2": 3.3,
        },
        "proj-icenv-masculino": {
            "codigo_obra": "OBRA-02",
            "tipo_obra": "Reforma Sanitária Coletiva (Feminino Opção 2)",
            "endereco_obra": "Templo Principal — Banheiro Feminino (Opção 2)",
            "responsavel_tecnico": "Sandro Almeida",
            "mestre_obra": "Wagner",
            "regime_contratacao": "Empreitada Mão de Obra + Compra Direta",
            "area_total_m2": 14.25,
        },
    }
    for proj_id, meta in obra_defaults.items():
        proj_obj = db.query(Projeto).filter_by(id=proj_id).first()
        if proj_obj:
            if not proj_obj.cliente_id:
                proj_obj.cliente_id = "cli-icenv"
            if not proj_obj.projeto_macro_id:
                proj_obj.projeto_macro_id = "macro-icenv-2026"
            for field, val in meta.items():
                if not getattr(proj_obj, field, None):
                    setattr(proj_obj, field, val)
    db.commit()
    logger.info("Seed de Hierarquia Cliente -> Projeto -> Obras aplicado.")


