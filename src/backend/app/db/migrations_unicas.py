import logging
from datetime import datetime
from typing import Any, Dict, Optional
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.database import Base, SessionLocal, engine
from app.models.entities import Categoria, Compra, ItemCompra, ItemProjeto, Material, MigracaoAplicada
from app.services.taxonomia_service import (
    DEFAULT_NEW_CATEGORIAS,
    canonical_classe_name,
    ensure_taxonomia_canonica,
    resolve_classe,
    strip_accents_lower,
)

logger = logging.getLogger(__name__)

M001_CODE = "m001_taxonomia_unica_e_saneamento_icenv"


def ensure_schema_migrations(target_engine=None) -> None:
    """Aplica DDL aditivo idempotente da refatoração sem remoção de colunas."""
    eng = target_engine or engine
    alter_statements = [
        "ALTER TABLE categoria ADD COLUMN IF NOT EXISTS classe_id INTEGER REFERENCES classe_material(id) ON DELETE RESTRICT",
        "ALTER TABLE categoria ADD COLUMN IF NOT EXISTS subgrupo VARCHAR(100)",
        "ALTER TABLE preco_captura ADD COLUMN IF NOT EXISTS preco_por_embalagem NUMERIC(12, 2)",
        "ALTER TABLE preco_captura ADD COLUMN IF NOT EXISTS cobertura_por_embalagem NUMERIC(10, 3)",
        "ALTER TABLE preco_captura ADD COLUMN IF NOT EXISTS observacoes TEXT",
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS classe_id INTEGER REFERENCES classe_material(id) ON DELETE SET NULL",
        "ALTER TABLE item_compra ADD COLUMN IF NOT EXISTS classe_id INTEGER REFERENCES classe_material(id) ON DELETE SET NULL",
        "CREATE INDEX IF NOT EXISTS ix_categoria_classe_id ON categoria (classe_id)",
        "CREATE INDEX IF NOT EXISTS ix_item_projeto_classe_id ON item_projeto (classe_id)",
        "CREATE INDEX IF NOT EXISTS ix_item_compra_classe_id ON item_compra (classe_id)",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_classe_material_eh_diversos_true ON classe_material (eh_diversos) WHERE eh_diversos IS TRUE",
    ]
    with eng.begin() as conn:
        for stmt in alter_statements:
            conn.execute(text(stmt))


def _deduplicar_categorias(db: Session, classes_by_norm: Dict[str, Any]) -> Dict[str, int]:
    """Normaliza classe/classe_id em Categoria e mescla duplicatas (classe_id, tipo)."""
    cats = db.query(Categoria).order_by(Categoria.id.asc()).all()
    canon_groups: Dict[tuple, Categoria] = {}
    atualizadas = 0
    mescladas = 0

    for cat in cats:
        nome_canon = canonical_classe_name(cat.classe, fallback_diversos=True)
        cl = classes_by_norm.get(strip_accents_lower(nome_canon))
        if not cl:
            continue
        if cat.classe_id != cl.id or cat.classe != cl.nome:
            cat.classe_id = cl.id
            cat.classe = cl.nome
            atualizadas += 1

        key = (cl.id, strip_accents_lower(cat.tipo))
        keeper = canon_groups.get(key)
        if keeper is None:
            canon_groups[key] = cat
        else:
            repointed = (
                db.query(Material)
                .filter(Material.categoria_id == cat.id)
                .update({"categoria_id": keeper.id}, synchronize_session=False)
            )
            if repointed:
                db.flush()
            db.delete(cat)
            mescladas += 1

    db.flush()
    return {"categorias_atualizadas": atualizadas, "categorias_mescladas": mescladas}


def run_m001_taxonomia_unica_e_saneamento_icenv(db: Session) -> Dict[str, Any]:
    """
    Executa uma única vez a unificação de taxonomia e saneamento de dados ICENV.
    Seguro como no-op quando registros específicos da ICENV não existem (ex.: DB limpo de testes).
    """
    ja_aplicada = db.query(MigracaoAplicada).filter_by(codigo=M001_CODE).first()
    if ja_aplicada:
        return {"status": "already_applied", "codigo": M001_CODE, "aplicado_em": str(ja_aplicada.aplicado_em)}

    classes = ensure_taxonomia_canonica(db)
    classes_by_norm = {strip_accents_lower(c.nome): c for c in classes}
    resumo: Dict[str, Any] = {
        "classes_count": len(classes),
        "categorias_criadas": 0,
        "item_projeto_atualizados": 0,
        "item_compra_atualizados": 0,
        "icenv_correcoes": [],
    }

    dedup_stats = _deduplicar_categorias(db, classes_by_norm)
    resumo.update(dedup_stats)

    # Criar categorias iniciais das novas classes (Esquadrias & Vidraçaria e Materiais Diversos)
    for spec in DEFAULT_NEW_CATEGORIAS:
        cl = classes_by_norm.get(strip_accents_lower(spec["classe_nome"]))
        if not cl:
            continue
        exists = (
            db.query(Categoria)
            .filter(Categoria.classe_id == cl.id, Categoria.tipo.ilike(spec["tipo"]))
            .first()
        )
        if not exists:
            db.add(
                Categoria(
                    classe_id=cl.id,
                    classe=cl.nome,
                    subgrupo=spec.get("subgrupo"),
                    tipo=spec["tipo"],
                    unidade_padrao=spec["unidade_padrao"],
                    fator_embalagem_padrao=spec["fator_embalagem_padrao"],
                )
            )
            resumo["categorias_criadas"] += 1
    db.flush()

    cl_esq = classes_by_norm.get(strip_accents_lower("Esquadrias & Vidraçaria"))
    cl_pint = classes_by_norm.get(strip_accents_lower("Pintura"))
    cl_div = classes_by_norm.get(strip_accents_lower("Materiais Diversos"))

    # Cache material -> categoria para fallback quando ItemProjeto.classe_nome estiver ausente
    mats_by_id = {m.id: m for m in db.query(Material).all()}
    cats_by_id = {c.id: c for c in db.query(Categoria).all()}

    # 1. Normalizar e preencher classe_id em todos os ItemProjeto existentes
    for ip in db.query(ItemProjeto).all():
        raw_nome = ip.classe_nome
        if not raw_nome and ip.material_id and ip.material_id in mats_by_id:
            cat_m = cats_by_id.get(mats_by_id[ip.material_id].categoria_id)
            raw_nome = cat_m.classe if cat_m else None
        norm_nome = canonical_classe_name(raw_nome, fallback_diversos=True)
        cl = classes_by_norm.get(strip_accents_lower(norm_nome)) or cl_div
        if cl and (ip.classe_id != cl.id or ip.classe_nome != cl.nome):
            ip.classe_id = cl.id
            ip.classe_nome = cl.nome
            resumo["item_projeto_atualizados"] += 1

    # 2. Saneamento específico de registros ICENV (no-op seguro se inexistentes)
    if cl_esq:
        ip_venez = db.query(ItemProjeto).filter_by(id="item-pas-venezianas-dormitorio").first()
        if ip_venez:
            antes = {"classe_id": ip_venez.classe_id, "classe_nome": ip_venez.classe_nome}
            ip_venez.classe_id = cl_esq.id
            ip_venez.classe_nome = cl_esq.nome
            resumo["icenv_correcoes"].append({"alvo": "item-pas-venezianas-dormitorio", "antes": antes, "depois": cl_esq.nome})

        # OV-1918242567 Veneziana Sodimac -> item-pas-venezianas-dormitorio + Esquadrias & Vidraçaria
        comp_ov = db.query(Compra).filter(Compra.numero_nf.ilike("%1918242567%")).all()
        comp_ov_ids = [c.id for c in comp_ov]
        ics_venez = []
        if comp_ov_ids:
            ics_venez.extend(db.query(ItemCompra).filter(ItemCompra.compra_id.in_(comp_ov_ids)).all())
        ics_venez.extend(db.query(ItemCompra).filter(ItemCompra.descricao_nf.ilike("%veneziana%")).all())
        seen_ic = set()
        for ic in ics_venez:
            if ic.id in seen_ic:
                continue
            seen_ic.add(ic.id)
            if "veneziana" in strip_accents_lower(ic.descricao_nf):
                antes_ic = {"item_projeto_id": ic.item_projeto_id, "classe_classificacao": ic.classe_classificacao}
                if ip_venez:
                    ic.item_projeto_id = ip_venez.id
                ic.classe_id = cl_esq.id
                ic.classe_classificacao = cl_esq.nome
                resumo["icenv_correcoes"].append({"alvo": ic.id, "desc": ic.descricao_nf, "antes": antes_ic, "depois": cl_esq.nome})

    if cl_pint:
        # Massa Acrílica Coral (NFC-e 40.956 e 9401/88658) vinculada indevidamente a item-pas-6 -> desvincular e classificar em Pintura
        ics_massa = (
            db.query(ItemCompra)
            .filter(ItemCompra.descricao_nf.ilike("%massa acril%"))
            .all()
        )
        # Incluir também com acento
        ics_massa_acc = (
            db.query(ItemCompra)
            .filter(ItemCompra.descricao_nf.ilike("%massa acríl%"))
            .all()
        )
        seen_m = set()
        for ic in ics_massa + ics_massa_acc:
            if ic.id in seen_m:
                continue
            seen_m.add(ic.id)
            if ic.item_projeto_id == "item-pas-6" or "coral" in strip_accents_lower(ic.descricao_nf):
                antes_m = {"item_projeto_id": ic.item_projeto_id, "classe_classificacao": ic.classe_classificacao}
                if ic.item_projeto_id == "item-pas-6":
                    ic.item_projeto_id = None
                ic.classe_id = cl_pint.id
                ic.classe_classificacao = cl_pint.nome
                resumo["icenv_correcoes"].append({"alvo": ic.id, "desc": ic.descricao_nf, "antes": antes_m, "depois": cl_pint.nome})

    if cl_esq:
        # Reclassificar esquadrias, portas, batentes, fechaduras, vitrôs e box temperado (NF-e 002.366, PED-005578, NF 000.000.190)
        nfs_esq = (
            db.query(Compra)
            .filter(
                (Compra.numero_nf.ilike("%002.366%"))
                | (Compra.numero_nf.ilike("%005578%"))
                | (Compra.numero_nf.ilike("%000.000.190%"))
            )
            .all()
        )
        nf_esq_ids = {c.id for c in nfs_esq}
        esq_terms = (
            "porta semi",
            "porta macica",
            "porta madeira",
            "porta de ",
            "batente",
            "guarnicao",
            "fechadura",
            "vitro",
            "box ",
            "box de correr",
            "veneziana",
            "janela",
            "esquadria",
            "espelho",
        )
        esq_exclude = ("porta toalha", "porta-toalha", "porta grelha", "porta-grelha", "porta papel", "porta sabonete")
        for ic in db.query(ItemCompra).all():
            dl = strip_accents_lower(ic.descricao_nf)
            if any(ex in dl for ex in esq_exclude):
                continue
            if ic.compra_id in nf_esq_ids or any(t in dl for t in esq_terms):
                # Não mover materiais não relacionados de notas mistas se forem cimento/tinta/etc.
                if ic.compra_id in nf_esq_ids and not any(t in dl for t in esq_terms) and "vidro" not in dl and "folha" not in dl and "aluminio" not in dl:
                    continue
                if ic.classe_id != cl_esq.id or ic.classe_classificacao != cl_esq.nome:
                    ic.classe_id = cl_esq.id
                    ic.classe_classificacao = cl_esq.nome
                    if ic.item_projeto_id:
                        ip_l = db.query(ItemProjeto).filter_by(id=ic.item_projeto_id).first()
                        if ip_l:
                            ip_l.classe_id = cl_esq.id
                            ip_l.classe_nome = cl_esq.nome
                    resumo["icenv_correcoes"].append({"alvo": ic.id, "desc": ic.descricao_nf, "depois": cl_esq.nome})

    # 3. Backfill final de classe_id/classe_classificacao em todos os ItemCompra restantes
    wbs_by_id = {ip.id: ip for ip in db.query(ItemProjeto).all()}
    for ic in db.query(ItemCompra).all():
        target_cl = None
        if ic.item_projeto_id and ic.item_projeto_id in wbs_by_id:
            ip_l = wbs_by_id[ic.item_projeto_id]
            target_cl = resolve_classe(db, classe_id=ip_l.classe_id, classe_nome=ip_l.classe_nome, fallback_diversos=False)
        if not target_cl and ic.classe_classificacao:
            target_cl = resolve_classe(db, classe_id=ic.classe_id, classe_nome=ic.classe_classificacao, fallback_diversos=False)
        if not target_cl:
            from app.services.orcamento_sync_service import infer_classe_from_descricao

            inferred = infer_classe_from_descricao(ic.descricao_nf or "", db=db)
            target_cl = resolve_classe(db, classe_nome=inferred, fallback_diversos=True)
        if target_cl and (ic.classe_id != target_cl.id or ic.classe_classificacao != target_cl.nome):
            ic.classe_id = target_cl.id
            ic.classe_classificacao = target_cl.nome
            resumo["item_compra_atualizados"] += 1

    db.add(MigracaoAplicada(codigo=M001_CODE, aplicado_em=datetime.utcnow(), detalhes=resumo))
    db.commit()
    return {"status": "applied", "codigo": M001_CODE, "resumo": resumo}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations(engine)
    db = SessionLocal()
    try:
        out = run_m001_taxonomia_unica_e_saneamento_icenv(db)
        logger.info(f"Resultado migração {M001_CODE}: {out}")
        print(out)
    finally:
        db.close()
