import re
import unicodedata
from typing import Any, Dict, List, Optional, Tuple
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.entities import Categoria, ClasseMaterial, Material


CANONICAL_CLASSES: List[Dict[str, Any]] = [
    {
        "ordem": 10,
        "nome": "Caçambas & Serviços Preliminares",
        "slug": "cacambas-servicos-preliminares",
        "icone": "truck",
        "eh_diversos": False,
    },
    {
        "ordem": 20,
        "nome": "Bruto / Estrutura",
        "slug": "bruto-estrutura",
        "icone": "layers",
        "eh_diversos": False,
    },
    {
        "ordem": 30,
        "nome": "Hidráulica",
        "slug": "hidraulica",
        "icone": "droplets",
        "eh_diversos": False,
    },
    {
        "ordem": 40,
        "nome": "Elétrica",
        "slug": "eletrica",
        "icone": "zap",
        "eh_diversos": False,
    },
    {
        "ordem": 50,
        "nome": "Revestimento",
        "slug": "revestimento",
        "icone": "grid",
        "eh_diversos": False,
    },
    {
        "ordem": 60,
        "nome": "Gesso & Drywall",
        "slug": "gesso-drywall",
        "icone": "panel-top",
        "eh_diversos": False,
    },
    {
        "ordem": 70,
        "nome": "Esquadrias & Vidraçaria",
        "slug": "esquadrias-vidracaria",
        "icone": "door-open",
        "eh_diversos": False,
    },
    {
        "ordem": 80,
        "nome": "Louças & Metais",
        "slug": "loucas-metais",
        "icone": "bath",
        "eh_diversos": False,
    },
    {
        "ordem": 90,
        "nome": "Marmoraria & Divisórias",
        "slug": "marmoraria-divisorias",
        "icone": "square",
        "eh_diversos": False,
    },
    {
        "ordem": 100,
        "nome": "Pintura",
        "slug": "pintura",
        "icone": "paint-bucket",
        "eh_diversos": False,
    },
    {
        "ordem": 110,
        "nome": "Materiais Diversos",
        "slug": "materiais-diversos",
        "icone": "package",
        "eh_diversos": True,
    },
]

DEFAULT_NEW_CATEGORIAS: List[Dict[str, Any]] = [
    {
        "classe_nome": "Esquadrias & Vidraçaria",
        "subgrupo": "Esquadrias",
        "tipo": "Janelas e Venezianas",
        "unidade_padrao": "un",
        "fator_embalagem_padrao": 1.0,
    },
    {
        "classe_nome": "Esquadrias & Vidraçaria",
        "subgrupo": "Esquadrias",
        "tipo": "Portas, Batentes e Ferragens",
        "unidade_padrao": "un",
        "fator_embalagem_padrao": 1.0,
    },
    {
        "classe_nome": "Esquadrias & Vidraçaria",
        "subgrupo": "Vidraçaria",
        "tipo": "Box Temperado e Espelhos",
        "unidade_padrao": "m2",
        "fator_embalagem_padrao": 1.0,
    },
    {
        "classe_nome": "Materiais Diversos",
        "subgrupo": "Diversos",
        "tipo": "Insumos Diversos de Obra",
        "unidade_padrao": "un",
        "fator_embalagem_padrao": 1.0,
    },
    {
        "classe_nome": "Materiais Diversos",
        "subgrupo": "Consumíveis",
        "tipo": "Consumíveis, Lixas e Fixação",
        "unidade_padrao": "un",
        "fator_embalagem_padrao": 1.0,
    },
]

CLASSE_ALIASES: Dict[str, str] = {
    "cacambas & infra": "Caçambas & Serviços Preliminares",
    "cacambas & servicos": "Caçambas & Serviços Preliminares",
    "cacambas & servicos preliminares": "Caçambas & Serviços Preliminares",
    "estrutura / alvenaria": "Bruto / Estrutura",
    "bruto / estrutura": "Bruto / Estrutura",
    "argamassas e brutos": "Bruto / Estrutura",
    "hidraulica": "Hidráulica",
    "eletrica": "Elétrica",
    "iluminacao": "Elétrica",
    "revestimento": "Revestimento",
    "revestimentos": "Revestimento",
    "forro & gesso": "Gesso & Drywall",
    "gesso & forro": "Gesso & Drywall",
    "gesso & drywall": "Gesso & Drywall",
    "esquadrias": "Esquadrias & Vidraçaria",
    "esquadrias & vidracaria": "Esquadrias & Vidraçaria",
    "esquadrias e vidracaria": "Esquadrias & Vidraçaria",
    "marcenaria": "Esquadrias & Vidraçaria",
    "loucas & metais": "Louças & Metais",
    "marmoraria": "Marmoraria & Divisórias",
    "marmoraria & divisorias": "Marmoraria & Divisórias",
    "pintura": "Pintura",
    "tintas e pintura": "Pintura",
    "materiais diversos": "Materiais Diversos",
    "materiais gerais": "Materiais Diversos",
    "ferragens e ferramentas": "Materiais Diversos",
    "climatizacao": "Materiais Diversos",
    "mao de obra e servicos": "Caçambas & Serviços Preliminares",
}


def strip_accents_lower(text: Optional[str]) -> str:
    """Normaliza string para comparação sem acentos e em minúsculas."""
    if not text:
        return ""
    nfkd = unicodedata.normalize("NFKD", text.strip())
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch)).lower()


def canonical_classe_name(raw_name: Optional[str], fallback_diversos: bool = False) -> str:
    """Converte alias legado em nome canônico de classe_material."""
    key = re.sub(r"\s+", " ", strip_accents_lower(raw_name))
    if key in CLASSE_ALIASES:
        return CLASSE_ALIASES[key]
    for spec in CANONICAL_CLASSES:
        if strip_accents_lower(spec["nome"]) == key:
            return spec["nome"]
    if fallback_diversos or not (raw_name or "").strip():
        return "Materiais Diversos"
    return (raw_name or "").strip()


def ensure_taxonomia_canonica(db: Session) -> List[ClasseMaterial]:
    """Garante as 11 classes canônicas em classe_material sem sobrescrever customizações."""
    existing_by_slug = {c.slug: c for c in db.query(ClasseMaterial).all()}
    existing_by_name = {strip_accents_lower(c.nome): c for c in existing_by_slug.values()}
    changed = False
    for spec in CANONICAL_CLASSES:
        row = existing_by_slug.get(spec["slug"]) or existing_by_name.get(strip_accents_lower(spec["nome"]))
        if not row:
            db.add(ClasseMaterial(**spec))
            changed = True
    if changed:
        db.flush()
    return db.query(ClasseMaterial).filter(ClasseMaterial.ativo.is_(True)).order_by(ClasseMaterial.ordem, ClasseMaterial.id).all()


def get_classes_ordered(db: Session) -> List[ClasseMaterial]:
    """Retorna classes ativas ordenadas por sequência construtiva."""
    rows = (
        db.query(ClasseMaterial)
        .filter(ClasseMaterial.ativo.is_(True))
        .order_by(ClasseMaterial.ordem, ClasseMaterial.id)
        .all()
    )
    if not rows:
        rows = ensure_taxonomia_canonica(db)
    return rows


def get_default_diversos_classe(db: Session) -> ClasseMaterial:
    """Retorna a classe fallback (eh_diversos = TRUE)."""
    row = db.query(ClasseMaterial).filter(ClasseMaterial.eh_diversos.is_(True)).first()
    if not row:
        ensure_taxonomia_canonica(db)
        row = db.query(ClasseMaterial).filter(ClasseMaterial.eh_diversos.is_(True)).first()
    if not row:
        raise HTTPException(status_code=500, detail="Classe padrão 'Materiais Diversos' não configurada.")
    return row


def resolve_classe(
    db: Session,
    classe_id: Optional[int] = None,
    classe_nome: Optional[str] = None,
    fallback_diversos: bool = False,
) -> Optional[ClasseMaterial]:
    """Resolve ClasseMaterial por ID ou nome/alias."""
    if classe_id is not None:
        row = db.query(ClasseMaterial).filter_by(id=classe_id).first()
        if not row:
            raise HTTPException(status_code=404, detail=f"Classe de material id={classe_id} não encontrada.")
        return row
    if classe_nome and classe_nome.strip():
        norm_name = canonical_classe_name(classe_nome, fallback_diversos=False)
        classes = get_classes_ordered(db)
        by_norm = {strip_accents_lower(c.nome): c for c in classes}
        found = by_norm.get(strip_accents_lower(norm_name))
        if found:
            return found
    if fallback_diversos:
        return get_default_diversos_classe(db)
    return None


def get_taxonomia_arvore(db: Session) -> List[Dict[str, Any]]:
    """Retorna árvore ordenada: 11 classes canônicas com suas categorias Nível 2."""
    classes = get_classes_ordered(db)
    cats = db.query(Categoria).order_by(Categoria.subgrupo.asc().nullslast(), Categoria.tipo.asc(), Categoria.id.asc()).all()
    by_classe_id: Dict[int, List[Categoria]] = {}
    by_norm_name: Dict[str, int] = {strip_accents_lower(c.nome): c.id for c in classes}
    for cat in cats:
        cid = cat.classe_id or by_norm_name.get(strip_accents_lower(canonical_classe_name(cat.classe)))
        if cid is not None:
            by_classe_id.setdefault(cid, []).append(cat)

    return [
        {
            "id": cl.id,
            "nome": cl.nome,
            "slug": cl.slug,
            "ordem": cl.ordem,
            "icone": cl.icone,
            "eh_diversos": bool(cl.eh_diversos),
            "categorias": [
                {
                    "id": c.id,
                    "classe_id": cl.id,
                    "classe": cl.nome,
                    "subgrupo": c.subgrupo,
                    "tipo": c.tipo,
                    "unidade_padrao": c.unidade_padrao,
                    "fator_embalagem_padrao": float(c.fator_embalagem_padrao or 1.0),
                }
                for c in by_classe_id.get(cl.id, [])
            ],
        }
        for cl in classes
    ]


def create_categoria(
    db: Session,
    classe_id: int,
    tipo: str,
    unidade_padrao: str = "un",
    fator_embalagem_padrao: float = 1.0,
    subgrupo: Optional[str] = None,
) -> Categoria:
    """Cria nova categoria vinculada a classe_material canônica."""
    cl = resolve_classe(db, classe_id=classe_id)
    tipo_clean = (tipo or "").strip()
    if not tipo_clean:
        raise HTTPException(status_code=400, detail="O campo 'tipo' da categoria é obrigatório.")
    dup = (
        db.query(Categoria)
        .filter(Categoria.classe_id == cl.id, Categoria.tipo.ilike(tipo_clean))
        .first()
    )
    if dup:
        raise HTTPException(status_code=409, detail=f"Categoria '{tipo_clean}' já existe em '{cl.nome}'.")
    cat = Categoria(
        classe_id=cl.id,
        classe=cl.nome,
        subgrupo=(subgrupo or "").strip() or None,
        tipo=tipo_clean,
        unidade_padrao=(unidade_padrao or "un").strip(),
        fator_embalagem_padrao=fator_embalagem_padrao or 1.0,
    )
    db.add(cat)
    db.flush()
    return cat


def update_categoria(
    db: Session,
    categoria_id: int,
    classe_id: Optional[int] = None,
    subgrupo: Optional[str] = None,
    tipo: Optional[str] = None,
    unidade_padrao: Optional[str] = None,
    fator_embalagem_padrao: Optional[float] = None,
) -> Categoria:
    """Atualiza categoria mantendo vínculo válido com classe_material."""
    cat = db.query(Categoria).filter_by(id=categoria_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Categoria não encontrada.")
    if classe_id is not None:
        cl = resolve_classe(db, classe_id=classe_id)
        cat.classe_id = cl.id
        cat.classe = cl.nome
    if subgrupo is not None:
        cat.subgrupo = subgrupo.strip() or None
    if tipo is not None:
        tipo_clean = tipo.strip()
        if not tipo_clean:
            raise HTTPException(status_code=400, detail="O campo 'tipo' não pode ser vazio.")
        cat.tipo = tipo_clean
    if unidade_padrao is not None:
        cat.unidade_padrao = unidade_padrao.strip() or "un"
    if fator_embalagem_padrao is not None:
        cat.fator_embalagem_padrao = fator_embalagem_padrao
    db.flush()
    return cat


def delete_categoria(db: Session, categoria_id: int) -> None:
    """Remove categoria bloqueando com 409 se houver materiais referenciando-a."""
    cat = db.query(Categoria).filter_by(id=categoria_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Categoria não encontrada.")
    mats_count = db.query(Material).filter_by(categoria_id=cat.id).count()
    if mats_count > 0:
        raise HTTPException(
            status_code=409,
            detail=f"Não é possível excluir a categoria '{cat.tipo}': existem {mats_count} material(is) vinculados.",
        )
    db.delete(cat)
    db.flush()
