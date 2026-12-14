import re
import unicodedata
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.entities import (
    Ambiente,
    Categoria,
    Cenario,
    ClasseMaterial,
    Compra,
    Fornecedor,
    ItemCompra,
    ItemDevolucao,
    ItemProjeto,
    Material,
    NfAlocacaoFase,
    Projeto,
    RegistroAuditoria,
)
from app.services.nf_split_service import get_projeto_compras_valor, signed_nf_value
from app.services.servico_service import get_projeto_servicos_valores
from app.services.taxonomia_service import (
    CLASSE_ALIASES as CANONICAL_CLASSE_ALIASES,
    canonical_classe_name,
    get_classes_ordered,
    get_default_diversos_classe,
    resolve_classe,
)

CLASSE_KEYWORDS: List[Tuple[str, List[str]]] = [
    (
        "Esquadrias & Vidraçaria",
        [
            "veneziana",
            "janela",
            "porta semi",
            "porta macica",
            "porta de madeira",
            "porta pivotante",
            "kit porta",
            "folha de porta",
            "esquadria",
            "batente",
            "guarnicao",
            "fechadura",
            "dobradica",
            "vitro",
            "box ",
            "vidro",
            "espelho",
            "sacada",
            "folhas",
        ],
    ),
    (
        "Revestimento",
        [
            "porcelanato",
            "revestimento",
            "azulejo",
            "pastilha",
            "argamassa",
            "ac-iii",
            "aciii",
            "ac3",
            "ac-ii",
            "ac2",
            "rejunte",
            "espacador",
            "nivelador",
            "cunha",
            "portinari",
            "incepa",
            "eliane",
            "portokoll",
            "quartzolit",
            "glacial",
            "verona",
        ],
    ),
    (
        "Louças & Metais",
        [
            "bacia",
            "vaso",
            "caixa acoplada",
            "cuba",
            "lavatorio",
            "torneira",
            "misturador",
            "acabamento",
            "chuveiro",
            "ducha",
            "assento",
            "engate",
            "sifao",
            "valvula",
            "ralo",
            "grelha",
            "porta-grelha",
            "porta grelha",
            "saboneteira",
            "papeleira",
            "toalheiro",
            "mictorio",
            "celite",
            "kohler",
            "definit",
            "docol",
            "monocomando",
            "descarga",
        ],
    ),
    (
        "Hidráulica",
        [
            "tubo",
            "pvc",
            "esgoto",
            "joelho",
            "luva",
            "cap ",
            "adesivo",
            "cola pvc",
            "veda rosca",
            "caixa sifonada",
            "registro gaveta",
            "registro pressao",
            "base deca",
            "base docol",
            "base reg",
            "juncao",
            "reducao",
            "anel vedacao",
            "tigre",
            "krona",
            "te ",
            "adaptador",
            "nipple",
            "bucha red",
            "flexivel",
        ],
    ),
    (
        "Elétrica",
        [
            "cabo",
            "fio ",
            "disjuntor",
            "interruptor",
            "tomada",
            "conduite",
            "eletroduto",
            "barramento",
            "haste aterramento",
            "fotocelula",
            "caixa luz",
            "caixa insp",
            "centro embutir",
            "quadro",
            "terminal",
            "plafon",
            "led",
            "lampada",
            "fita isolante",
            "andra",
            "steck",
            "tigreflex",
            "dr ",
        ],
    ),
    (
        "Bruto / Estrutura",
        [
            "cimento",
            "areia",
            "brita",
            "pedra",
            "bloco",
            "tijolo",
            "canaleta",
            "cal ",
            "impermeabilizante",
            "viaplus",
            "vedacit",
            "malha",
            "ferro",
            "vergalhao",
            "coluna",
            "trelica",
            "lajota",
            "arame",
            "prego",
            "lona",
            "tabua",
            "sarrafo",
            "pontalete",
            "votoran",
            "caue",
            "reboco",
            "chapisco",
        ],
    ),
    (
        "Marmoraria & Divisórias",
        [
            "granito",
            "marmore",
            "soleira",
            "peitoril",
            "bancada",
            "divisoria",
            "nicho",
        ],
    ),
    (
        "Gesso & Drywall",
        [
            "gesso",
            "drywall",
            "forro",
            "tabica",
            "f530",
            "placa ru",
            "knauf",
            "placo",
        ],
    ),
    (
        "Pintura",
        [
            "tinta",
            "selador",
            "massa corrida",
            "massa acrilica",
            "lixa",
            "rolo",
            "pincel",
            "solvente",
            "verniz",
            "fita crepe",
            "esmalte",
            "limpador",
            "luxens",
            "suvinil",
            "coral",
        ],
    ),
    (
        "Caçambas & Serviços Preliminares",
        [
            "cacamba",
            "entulho",
            "saco lixo",
            "saco rafi",
            "limpeza",
            "descarte",
        ],
    ),
]

BRAND_MARKERS = {
    "celite",
    "kohler",
    "portinari",
    "incepa",
    "quartzolit",
    "portokoll",
    "tigre",
    "krona",
    "deca",
    "docol",
    "votoran",
    "caue",
    "eliane",
    "luxens",
    "steck",
    "viaplus",
    "vedacit",
    "ourolux",
    "definit",
    "taut",
    "verona",
    "glacial",
    "java",
    "corumba",
    "suvinil",
    "coral",
}

STOPWORDS = {
    "de",
    "da",
    "do",
    "das",
    "dos",
    "para",
    "com",
    "sem",
    "por",
    "em",
    "no",
    "na",
    "nos",
    "nas",
    "um",
    "uma",
    "e",
    "ou",
    "p/",
    "c/",
    "un",
    "pc",
    "cx",
    "sc",
    "kg",
    "m2",
    "m3",
    "mm",
    "cm",
    "lote",
    "kit",
}


def strip_accents_lower(text: Optional[str]) -> str:
    if not text:
        return ""
    nfkd = unicodedata.normalize("NFKD", str(text))
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch)).lower().strip()


def canonical_classe(raw: Optional[str]) -> str:
    return canonical_classe_name(raw, fallback_diversos=True)


def infer_classe_from_descricao(descricao: Optional[str], db: Optional[Session] = None) -> str:
    norm = f" {strip_accents_lower(descricao)} "
    if norm.strip():
        for classe, keywords in CLASSE_KEYWORDS:
            for kw in keywords:
                if kw in norm:
                    return classe
    if db is not None:
        return get_default_diversos_classe(db).nome
    return "Materiais Diversos"


def _tokenize(text: Optional[str]) -> set:
    norm = strip_accents_lower(text)
    norm = re.sub(r"[^a-z0-9\s]", " ", norm)
    tokens = set()
    for t in norm.split():
        if t in STOPWORDS:
            continue
        if len(t) >= 2:
            tokens.add(t)
    return tokens


def compute_match_score(
    ic_desc: str,
    ic_classe: str,
    ip_desc: str,
    ip_classe: str,
    ic_unit_price: float = 0.0,
    ip_unit_price: float = 0.0,
) -> float:
    t_nf = _tokenize(ic_desc)
    t_wbs = _tokenize(ip_desc)
    if not t_nf or not t_wbs:
        return 0.0

    inter = t_nf & t_wbs
    if not inter:
        return 0.0

    jaccard = len(inter) / max(len(t_nf | t_wbs), 1)
    recall_nf = len(inter) / max(len(t_nf), 1)
    recall_wbs = len(inter) / max(len(t_wbs), 1)
    score = (0.45 * jaccard) + (0.35 * max(recall_nf, recall_wbs))

    c_nf = canonical_classe(ic_classe)
    c_wbs = canonical_classe(ip_classe)
    if c_nf != "Geral" and c_wbs != "Geral":
        if c_nf == c_wbs:
            score += 0.18
        elif {c_nf, c_wbs} == {"Hidráulica", "Louças & Metais"} or {c_nf, c_wbs} == {"Bruto / Estrutura", "Revestimento"}:
            score += 0.02
        else:
            score -= 0.18

    brand_hits = inter & BRAND_MARKERS
    if brand_hits:
        score += min(0.22, 0.14 * len(brand_hits))

    if ic_unit_price > 0 and ip_unit_price > 0:
        ratio = min(ic_unit_price, ip_unit_price) / max(ic_unit_price, ip_unit_price)
        if ratio >= 0.85:
            score += 0.10
        elif ratio >= 0.65:
            score += 0.05

    return round(max(0.0, min(0.99, score)), 3)


def get_item_projeto_meta(
    db: Session,
    it: ItemProjeto,
    mats_by_id: Optional[Dict[str, Material]] = None,
    cats_by_id: Optional[Dict[int, Categoria]] = None,
    ambs_by_id: Optional[Dict[str, Ambiente]] = None,
    classes_by_id: Optional[Dict[int, ClasseMaterial]] = None,
) -> Dict[str, Any]:
    mat = mats_by_id.get(it.material_id) if (mats_by_id is not None and it.material_id) else (
        db.query(Material).filter_by(id=it.material_id).first() if it.material_id else None
    )
    cat = cats_by_id.get(mat.categoria_id) if (cats_by_id is not None and mat and mat.categoria_id) else (
        db.query(Categoria).filter_by(id=mat.categoria_id).first() if (mat and mat.categoria_id) else None
    )
    amb = ambs_by_id.get(it.ambiente_id) if (ambs_by_id is not None and it.ambiente_id) else (
        db.query(Ambiente).filter_by(id=it.ambiente_id).first() if it.ambiente_id else None
    )

    desc = (it.descricao_item or "").strip() or (mat.descricao if mat else "Material do Orçamento")
    fab = (it.fabricante_item or "").strip() or (mat.fabricante if mat else None)

    classe_obj = classes_by_id.get(it.classe_id) if (classes_by_id is not None and it.classe_id) else (
        db.query(ClasseMaterial).filter_by(id=it.classe_id).first() if it.classe_id else None
    )
    if not classe_obj and cat and cat.classe_id:
        classe_obj = classes_by_id.get(cat.classe_id) if classes_by_id is not None else db.query(ClasseMaterial).filter_by(id=cat.classe_id).first()

    if classe_obj:
        classe = classe_obj.nome
        classe_id = classe_obj.id
    else:
        raw_classe = (it.classe_nome or "").strip() or (cat.classe if cat else None) or infer_classe_from_descricao(desc, db=db)
        classe = canonical_classe(raw_classe)
        cl_resolved = resolve_classe(db, classe_nome=classe, fallback_diversos=True)
        classe_id = cl_resolved.id if cl_resolved else None

    tipo = (it.tipo_nome or "").strip() or (cat.tipo if cat else None) or desc
    cat_nome = (it.categoria_nome or "").strip() or tipo or classe
    unidade = (it.unidade or "").strip() or (mat.unidade_venda if mat else "un") or "un"

    return {
        "material_nome": desc,
        "fabricante": fab,
        "classe_id": classe_id,
        "classe": classe,
        "categoria": cat_nome,
        "tipo": tipo,
        "unidade": unidade,
        "ambiente_nome": amb.nome if amb else "Geral",
        "loja_referencia": it.loja_referencia,
        "origem_item": it.origem_item or "orcamento_base",
        "comprado_manual": bool(it.comprado_manual),
        "observacoes": it.observacoes,
    }


def _get_or_create_cenario_ativo(db: Session, proj: Projeto) -> Cenario:
    cen = db.query(Cenario).filter_by(projeto_id=proj.id, ativo=True).first()
    if not cen:
        cen = db.query(Cenario).filter_by(projeto_id=proj.id).first()
    if not cen:
        cen = Cenario(
            id=f"cenario-{proj.id}-std",
            projeto_id=proj.id,
            nome=f"Cenário Executivo Oficial ({proj.codigo_obra or proj.nome})",
            ativo=True,
        )
        db.add(cen)
        db.flush()
    return cen


def _get_or_create_ambiente_default(db: Session, projeto_id: str) -> Ambiente:
    amb = db.query(Ambiente).filter_by(projeto_id=projeto_id).first()
    if not amb:
        amb = Ambiente(
            id=f"amb-{projeto_id}-geral",
            projeto_id=projeto_id,
            nome="Área Geral / Obra",
            area_piso=0.0,
            area_parede=0.0,
            perimetro=0.0,
        )
        db.add(amb)
        db.flush()
    return amb


def _compute_fase_frete_desconto_dev(
    db: Session, projeto_id: str
) -> Tuple[float, float, float, float, float]:
    """
    Calcula frete rateado, desconto geral rateado, devoluções líquidas,
    desconto proporcional já abatido nas devoluções item a item e devoluções globais (sem ItemDevolucao).
    """
    allocs = (
        db.query(NfAlocacaoFase, Compra)
        .join(Compra, NfAlocacaoFase.compra_id == Compra.id)
        .filter(NfAlocacaoFase.projeto_id == projeto_id)
        .all()
    )
    seen = set()
    frete_total = 0.0
    desc_total = 0.0
    dev_total = 0.0
    desc_devolvido_itens_total = 0.0
    dev_global_sem_itens_total = 0.0

    # Pre-carregar ItemDevolucao apenas para compras de devolucao vinculadas a fase
    dev_comp_ids = [comp.id for _, comp in allocs if comp.tipo_documento == "devolucao_credito"]
    legacy_devs = db.query(Compra).filter(
        Compra.projeto_id == projeto_id, Compra.tipo_documento == "devolucao_credito"
    ).all()
    for lc in legacy_devs:
        if lc.id not in dev_comp_ids:
            dev_comp_ids.append(lc.id)
    item_devs_by_comp: Dict[str, List[ItemDevolucao]] = {}
    if dev_comp_ids:
        for idv in db.query(ItemDevolucao).filter(ItemDevolucao.compra_devolucao_id.in_(dev_comp_ids)).all():
            item_devs_by_comp.setdefault(idv.compra_devolucao_id, []).append(idv)

    for al, comp in allocs:
        seen.add(comp.id)
        if comp.tipo_documento == "devolucao_credito":
            val_dev_al = abs(float(al.valor_alocado or 0))
            dev_total += val_dev_al
            comp_tot_abs = abs(float(comp.valor_total or 0))
            fator_dev = (val_dev_al / comp_tot_abs) if comp_tot_abs > 0 else 1.0
            idvs = item_devs_by_comp.get(comp.id, [])
            if idvs:
                soma_itens_dev = sum(float(x.valor_devolvido_liquido or 0) for x in idvs) * fator_dev
                desc_devolvido_itens_total += sum(float(x.valor_desconto_proporcional or 0) for x in idvs) * fator_dev
                diff_override = round(val_dev_al - soma_itens_dev, 2)
                if abs(diff_override) >= 0.01:
                    dev_global_sem_itens_total += diff_override
            else:
                dev_global_sem_itens_total += val_dev_al
            continue
        tot = float(comp.valor_total or 0)
        fator = (float(al.valor_alocado or 0) / tot) if tot > 0 else 1.0
        frete_total += float(comp.valor_frete or 0) * fator
        desc_total += float(comp.valor_desconto_geral or 0) * fator

    legacy = db.query(Compra).filter(Compra.projeto_id == projeto_id).all()
    legacy_ids = [c.id for c in legacy if c.id not in seen]
    has_alloc_set = set()
    if legacy_ids:
        has_alloc_set = {
            row[0] for row in db.query(NfAlocacaoFase.compra_id).filter(NfAlocacaoFase.compra_id.in_(legacy_ids)).distinct().all()
        }
    for comp in legacy:
        if comp.id in seen or comp.id in has_alloc_set:
            continue
        if comp.tipo_documento == "devolucao_credito":
            val_dev_c = abs(float(comp.valor_total or 0))
            dev_total += val_dev_c
            idvs = item_devs_by_comp.get(comp.id, [])
            if idvs:
                soma_itens_dev = sum(float(x.valor_devolvido_liquido or 0) for x in idvs)
                desc_devolvido_itens_total += sum(float(x.valor_desconto_proporcional or 0) for x in idvs)
                diff_override = round(val_dev_c - soma_itens_dev, 2)
                if abs(diff_override) >= 0.01:
                    dev_global_sem_itens_total += diff_override
            else:
                dev_global_sem_itens_total += val_dev_c
        else:
            frete_total += float(comp.valor_frete or 0)
            desc_total += float(comp.valor_desconto_geral or 0)

    return (
        round(frete_total, 2),
        round(desc_total, 2),
        round(dev_total, 2),
        round(desc_devolvido_itens_total, 2),
        round(dev_global_sem_itens_total, 2),
    )


def _scale_value_with_penny_distribution(
    total_val: float,
    allocs_sorted: List[NfAlocacaoFase],
    target_projeto_id: str,
    total_nf: float,
) -> float:
    """Distribui total_val proporcionalmente entre alocações preservando soma exata em centavos."""
    if total_nf <= 0 or total_val == 0 or not allocs_sorted:
        return 0.0
    soma_aloc = sum(float(a.valor_alocado or 0) for a in allocs_sorted)
    if soma_aloc <= 0:
        return 0.0
    # Se as alocações cobrem 100% da NF, garante distribuição fechada de centavos
    covers_full = abs(soma_aloc - total_nf) <= 0.02
    denom = soma_aloc if covers_full else total_nf
    acc = 0.0
    for idx, a in enumerate(allocs_sorted):
        if covers_full and idx == len(allocs_sorted) - 1:
            part = round(total_val - acc, 2)
        else:
            fator = min(1.0, max(0.0, float(a.valor_alocado or 0) / denom))
            part = round(total_val * fator, 2)
            acc = round(acc + part, 2)
        if a.projeto_id == target_projeto_id:
            return part
    return 0.0


def get_conciliacao_fase(db: Session, projeto_id: str) -> Dict[str, Any]:
    """
    Retorna o balanço analítico e conciliado entre Orçamento (WBS + Tetos) e Compras (NFs/Itens) de uma fase.
    Invariante garantida:
      vinculados + avulsos + rateados + ajustes_frete_desconto_rateio == realizado_liquido_nf (tol <= R$ 0,02)
      e abs(ajustes - (frete_rateado - desconto_mantido_rateado - ajuste_dev_global)) <= 0,02 (quando sem discrepância de item).
    """
    proj = db.query(Projeto).filter_by(id=projeto_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Fase/projeto não encontrado.")

    cenario = db.query(Cenario).filter_by(projeto_id=proj.id, ativo=True).first()
    if not cenario:
        cenario = db.query(Cenario).filter_by(projeto_id=proj.id).first()

    # Pré-carregamento em lote para eliminar N+1
    classes_ordered = get_classes_ordered(db)
    classes_by_id: Dict[int, ClasseMaterial] = {c.id: c for c in classes_ordered}
    default_diversos = get_default_diversos_classe(db)
    cats_by_id: Dict[int, Categoria] = {c.id: c for c in db.query(Categoria).all()}
    mats_by_id: Dict[str, Material] = {m.id: m for m in db.query(Material).all()}
    ambs_by_id: Dict[str, Ambiente] = {a.id: a for a in db.query(Ambiente).filter_by(projeto_id=proj.id).all()}
    fornecedores: Dict[int, str] = {f.id: f.nome for f in db.query(Fornecedor).all()}

    itens_wbs_db = db.query(ItemProjeto).filter_by(cenario_id=cenario.id).all() if cenario else []
    wbs_by_id: Dict[str, ItemProjeto] = {it.id: it for it in itens_wbs_db}
    wbs_meta_map: Dict[str, Dict[str, Any]] = {
        it.id: get_item_projeto_meta(
            db, it, mats_by_id=mats_by_id, cats_by_id=cats_by_id, ambs_by_id=ambs_by_id, classes_by_id=classes_by_id
        )
        for it in itens_wbs_db
    }

    # Compras reais da fase (NFs alocadas via nf_alocacao_fase + legado)
    realizado_liquido_nf = get_projeto_compras_valor(db, projeto_id)
    (
        frete_rateado,
        desconto_rateado,
        devolucoes_total,
        desc_devolvido_itens_rateado,
        dev_global_sem_itens_rateado,
    ) = _compute_fase_frete_desconto_dev(db, projeto_id)

    # Identificar todas as compras ativas alocadas a esta fase via NfAlocacaoFase ou legado
    fase_allocs = (
        db.query(NfAlocacaoFase, Compra)
        .join(Compra, NfAlocacaoFase.compra_id == Compra.id)
        .filter(NfAlocacaoFase.projeto_id == projeto_id)
        .filter((Compra.tipo_documento != "devolucao_credito") | (Compra.tipo_documento.is_(None)))
        .order_by(Compra.data_compra.desc())
        .all()
    )
    allocated_compra_ids = [comp.id for _, comp in fase_allocs]
    all_allocs_by_compra: Dict[str, List[NfAlocacaoFase]] = {}
    if allocated_compra_ids:
        for al_all in (
            db.query(NfAlocacaoFase)
            .filter(NfAlocacaoFase.compra_id.in_(allocated_compra_ids))
            .order_by(NfAlocacaoFase.projeto_id.asc(), NfAlocacaoFase.id.asc())
            .all()
        ):
            all_allocs_by_compra.setdefault(al_all.compra_id, []).append(al_all)

    # Identificar compras com split percentual/valor_manual multi-fase vs alocação direta
    split_prop_compras: Dict[str, Tuple[Compra, List[NfAlocacaoFase]]] = {}
    direto_compra_ids: set = set()
    for al, comp in fase_allocs:
        allocs_list = all_allocs_by_compra.get(comp.id, [al])
        if (al.criterio_split in ("percentual", "valor_manual")) and len(allocs_list) > 1:
            split_prop_compras[comp.id] = (comp, allocs_list)
        else:
            direto_compra_ids.add(comp.id)

    # Carregar itens diretos da fase (unico, por_item, len==1 ou legado sem alocação)
    itens_diretos_rows = (
        db.query(ItemCompra, Compra)
        .join(Compra, ItemCompra.compra_id == Compra.id)
        .filter(ItemCompra.projeto_id == projeto_id)
        .filter((Compra.tipo_documento != "devolucao_credito") | (Compra.tipo_documento.is_(None)))
        .order_by(Compra.data_compra.desc(), ItemCompra.id)
        .all()
    )
    # Garantir inclusão de itens sem projeto_id explícito em alocações únicas (len == 1)
    seen_ic_ids = set()
    itens_para_processar: List[Tuple[ItemCompra, Compra, float, bool]] = []

    for ic, comp in itens_diretos_rows:
        if comp.id in split_prop_compras:
            continue
        seen_ic_ids.add(ic.id)
        itens_para_processar.append((ic, comp, 1.0, False))

    if direto_compra_ids:
        extra_single = (
            db.query(ItemCompra, Compra)
            .join(Compra, ItemCompra.compra_id == Compra.id)
            .filter(ItemCompra.compra_id.in_(list(direto_compra_ids)), ItemCompra.projeto_id.is_(None))
            .all()
        )
        for ic, comp in extra_single:
            if ic.id not in seen_ic_ids:
                seen_ic_ids.add(ic.id)
                itens_para_processar.append((ic, comp, 1.0, False))

    if split_prop_compras:
        split_comp_ids = list(split_prop_compras.keys())
        split_ics = (
            db.query(ItemCompra)
            .filter(ItemCompra.compra_id.in_(split_comp_ids))
            .order_by(ItemCompra.id)
            .all()
        )
        for ic in split_ics:
            if ic.id in seen_ic_ids:
                continue
            comp_obj, allocs_list = split_prop_compras[ic.compra_id]
            seen_ic_ids.add(ic.id)
            itens_para_processar.append((ic, comp_obj, -1.0, True))  # valor calculado por distribuição de centavos

    vinculados_por_wbs: Dict[str, List[Dict[str, Any]]] = {}
    itens_compra_pendentes: List[Dict[str, Any]] = []
    itens_compra_rateados: List[Dict[str, Any]] = []
    soma_itens_vinculados = 0.0
    soma_itens_avulsos = 0.0
    soma_itens_rateados = 0.0
    itens_compra_ativos_count = 0
    itens_compra_vinculados_count = 0
    classe_realizado_map: Dict[str, float] = {}

    for ic, comp, _, is_rateado in itens_para_processar:
        qtd_comp = float(ic.qtd_comprada or 0)
        qtd_dev = float(ic.qtd_devolvida or 0)
        qtd_liq = max(0.0, round(qtd_comp - qtd_dev, 4))
        v_unit = float(ic.preco_unitario_real or 0)
        st_ic = ic.status_item_compra or "ativo"
        v_liq_total = 0.0 if (st_ic == "devolvido" or qtd_liq <= 0.0001) else round(qtd_liq * v_unit, 2)

        if is_rateado:
            comp_obj, allocs_list = split_prop_compras[comp.id]
            tot_nf = float(comp_obj.valor_total or 0)
            v_liq = _scale_value_with_penny_distribution(v_liq_total, allocs_list, projeto_id, tot_nf)
            al_target = next((a for a in allocs_list if a.projeto_id == projeto_id), None)
            fator_eff = (float(al_target.valor_alocado or 0) / tot_nf) if (al_target and tot_nf > 0) else 0.0
        else:
            v_liq = v_liq_total
            fator_eff = 1.0

        mat_obj = mats_by_id.get(ic.material_id) if ic.material_id else None
        desc_nf = (ic.descricao_nf or "").strip() or (mat_obj.descricao if mat_obj else "Item da NF")
        forn_nome = fornecedores.get(comp.fornecedor_id, "Fornecedor")

        # Itens em rateio proporcional multi-fase não recebem vínculo WBS ambíguo entre fases
        ip_linked = (wbs_by_id.get(ic.item_projeto_id) if ic.item_projeto_id else None) if not is_rateado else None
        is_valid_link = ip_linked is not None

        # Classe canônica do ItemCompra
        ic_classe_obj = classes_by_id.get(ic.classe_id) if ic.classe_id else None
        if ic_classe_obj:
            ic_classe_str = ic_classe_obj.nome
            ic_classe_id = ic_classe_obj.id
        elif ic.classe_classificacao:
            ic_classe_str = canonical_classe(ic.classe_classificacao)
            cl_tmp = resolve_classe(db, classe_nome=ic_classe_str, fallback_diversos=True)
            ic_classe_id = cl_tmp.id if cl_tmp else default_diversos.id
        else:
            ic_classe_str = infer_classe_from_descricao(desc_nf, db=db)
            cl_tmp = resolve_classe(db, classe_nome=ic_classe_str, fallback_diversos=True)
            ic_classe_id = cl_tmp.id if cl_tmp else default_diversos.id

        if is_valid_link:
            # Classe efetiva: classe explícita do item de compra se já definida, senão classe do WBS
            classe_efetiva = ic_classe_str if ic.classe_id else wbs_meta_map[ip_linked.id]["classe"]
            soma_itens_vinculados = round(soma_itens_vinculados + v_liq, 2)
            if v_liq > 0:
                itens_compra_ativos_count += 1
                itens_compra_vinculados_count += 1
            vinculados_por_wbs.setdefault(ip_linked.id, []).append(
                {
                    "item_compra_id": ic.id,
                    "compra_id": comp.id,
                    "numero_nf": comp.numero_nf or comp.id,
                    "data_compra": str(comp.data_compra),
                    "fornecedor_nome": forn_nome,
                    "descricao_nf": desc_nf,
                    "qtd_comprada": qtd_comp,
                    "qtd_devolvida": qtd_dev,
                    "qtd_liquida": qtd_liq,
                    "preco_unitario_real": v_unit,
                    "valor_liquido": v_liq,
                    "status_item_compra": st_ic,
                    "classe_id": ic_classe_id,
                    "classe_classificacao": classe_efetiva,
                }
            )
        elif is_rateado:
            classe_efetiva = ic_classe_str
            soma_itens_rateados = round(soma_itens_rateados + v_liq, 2)
            if v_liq > 0:
                itens_compra_ativos_count += 1
                itens_compra_rateados.append(
                    {
                        "item_compra_id": ic.id,
                        "compra_id": comp.id,
                        "numero_nf": comp.numero_nf or comp.id,
                        "data_compra": str(comp.data_compra),
                        "fornecedor_nome": forn_nome,
                        "descricao_nf": desc_nf,
                        "qtd_comprada": qtd_comp,
                        "qtd_devolvida": qtd_dev,
                        "qtd_liquida": qtd_liq,
                        "preco_unitario_real": v_unit,
                        "valor_liquido_total_item": v_liq_total,
                        "fator_rateio": round(fator_eff, 4),
                        "valor_liquido": v_liq,
                        "classe_id": ic_classe_id,
                        "classe_classificacao": classe_efetiva,
                    }
                )
        else:
            classe_efetiva = ic_classe_str
            soma_itens_avulsos = round(soma_itens_avulsos + v_liq, 2)
            if v_liq > 0:
                itens_compra_ativos_count += 1
                best_ip_id: Optional[str] = None
                best_ip_nome: Optional[str] = None
                best_score = 0.0
                for cand in itens_wbs_db:
                    if (cand.status_item or "ativo") in ("devolvido", "substituido"):
                        continue
                    cmeta = wbs_meta_map[cand.id]
                    sc = compute_match_score(
                        ic_desc=desc_nf,
                        ic_classe=classe_efetiva,
                        ip_desc=cmeta["material_nome"],
                        ip_classe=cmeta["classe"],
                        ic_unit_price=v_unit,
                        ip_unit_price=float(cand.preco_unitario_estimado or 0),
                    )
                    if sc > best_score:
                        best_score = sc
                        best_ip_id = cand.id
                        best_ip_nome = cmeta["material_nome"]

                itens_compra_pendentes.append(
                    {
                        "item_compra_id": ic.id,
                        "compra_id": comp.id,
                        "numero_nf": comp.numero_nf or comp.id,
                        "data_compra": str(comp.data_compra),
                        "fornecedor_nome": forn_nome,
                        "descricao_nf": desc_nf,
                        "qtd_comprada": qtd_comp,
                        "qtd_devolvida": qtd_dev,
                        "qtd_liquida": qtd_liq,
                        "preco_unitario_real": v_unit,
                        "valor_liquido": v_liq,
                        "classe_id": ic_classe_id,
                        "classe_sugerida": classe_efetiva,
                        "sugestao_item_projeto_id": best_ip_id if best_score >= 0.30 else None,
                        "sugestao_item_nome": best_ip_nome if best_score >= 0.30 else None,
                        "score_confianca": best_score if best_score >= 0.30 else 0.0,
                    }
                )

        classe_realizado_map[classe_efetiva] = round(classe_realizado_map.get(classe_efetiva, 0.0) + v_liq, 2)

    ajustes_frete_desconto_rateio = round(
        realizado_liquido_nf - (soma_itens_vinculados + soma_itens_avulsos + soma_itens_rateados), 2
    )
    desconto_mantido_rateado = round(desconto_rateado - desc_devolvido_itens_rateado, 2)
    ajustes_esperado = round(frete_rateado - desconto_mantido_rateado - dev_global_sem_itens_rateado, 2)
    fechamento_diferenca_ajustes = round(ajustes_frete_desconto_rateio - ajustes_esperado, 2)

    # Consolidar itens do WBS
    wbs_orcado_base = 0.0
    wbs_aditivos = 0.0
    classe_planejado_map: Dict[str, float] = {}
    itens_wbs_out: List[Dict[str, Any]] = []

    for it in itens_wbs_db:
        meta = wbs_meta_map[it.id]
        st_item = it.status_item or "ativo"
        is_ativo = st_item not in ("devolvido", "substituido")
        qtd_orc = float(it.qtd_calculada_bruta or it.qtd_necessaria_liquida or 0)
        p_unit_est = float(it.preco_unitario_estimado or 0)
        val_orc = round(qtd_orc * p_unit_est, 2) if is_ativo else 0.0

        compras_vinc = vinculados_por_wbs.get(it.id, [])
        qtd_comp_liq = round(sum(c["qtd_liquida"] for c in compras_vinc), 4)
        val_real_liq = round(sum(c["valor_liquido"] for c in compras_vinc), 2)
        p_unit_real_med = round(val_real_liq / qtd_comp_liq, 2) if qtd_comp_liq > 0 else 0.0

        desvio_val = round(val_real_liq - val_orc, 2)
        desvio_pct = (
            round((desvio_val / val_orc) * 100.0, 1)
            if val_orc > 0
            else (100.0 if val_real_liq > 0 else 0.0)
        )

        if not is_ativo:
            status_sup = st_item
        elif qtd_comp_liq <= 0.0001:
            status_sup = "comprado" if meta["comprado_manual"] else "pendente"
        elif qtd_orc > 0 and qtd_comp_liq < qtd_orc * 0.95:
            status_sup = "parcial"
        elif (qtd_orc > 0 and qtd_comp_liq > qtd_orc * 1.05) or (val_orc > 0 and val_real_liq > val_orc * 1.05):
            status_sup = "excedente"
        else:
            status_sup = "comprado"

        if is_ativo:
            if meta["origem_item"] == "aditivo_compra":
                wbs_aditivos = round(wbs_aditivos + val_orc, 2)
            else:
                wbs_orcado_base = round(wbs_orcado_base + val_orc, 2)
            cl = meta["classe"]
            classe_planejado_map[cl] = round(classe_planejado_map.get(cl, 0.0) + val_orc, 2)

        itens_wbs_out.append(
            {
                "id": it.id,
                "ambiente_id": it.ambiente_id,
                "ambiente_nome": meta["ambiente_nome"],
                "material_nome": meta["material_nome"],
                "fabricante": meta["fabricante"],
                "classe": meta["classe"],
                "categoria": meta["categoria"],
                "tipo": meta["tipo"],
                "unidade": meta["unidade"],
                "origem_item": meta["origem_item"],
                "status_item": st_item,
                "qtd_orcada": qtd_orc,
                "preco_unitario_estimado": p_unit_est,
                "valor_orcado": val_orc,
                "qtd_comprada_liquida": qtd_comp_liq,
                "preco_unitario_real_medio": p_unit_real_med,
                "valor_realizado_liquido": val_real_liq,
                "desvio_valor": desvio_val,
                "desvio_pct": desvio_pct,
                "status_suprimento": status_sup,
                "comprado": bool(qtd_comp_liq > 0 or meta["comprado_manual"]),
                "comprado_manual": meta["comprado_manual"],
                "compras_vinculadas": compras_vinc,
            }
        )

    wbs_total_ativo = round(wbs_orcado_base + wbs_aditivos, 2)

    # Tabela fechada por classe ordenada via classe_material
    ordem_classes = [c.nome for c in classes_ordered]
    all_classes = set(classe_planejado_map.keys()) | set(classe_realizado_map.keys())
    sorted_classes = sorted(
        all_classes,
        key=lambda c: (ordem_classes.index(c) if c in ordem_classes else 999, c),
    )

    por_classe: List[Dict[str, Any]] = []
    for cl in sorted_classes:
        plan = round(classe_planejado_map.get(cl, 0.0), 2)
        real = round(classe_realizado_map.get(cl, 0.0), 2)
        desv = round(real - plan, 2)
        desv_pct = round((desv / plan) * 100.0, 1) if plan > 0 else (100.0 if real > 0 else 0.0)
        por_classe.append(
            {
                "classe": cl,
                "planejado": plan,
                "realizado": real,
                "desvio": desv,
                "desvio_pct": desv_pct,
                "status": "pendente" if real == 0 and plan > 0 else ("economia" if desv <= 0 else "excedente"),
            }
        )

    if abs(ajustes_frete_desconto_rateio) >= 0.01:
        por_classe.append(
            {
                "classe": "Fretes, Descontos & Ajustes NF",
                "planejado": 0.0,
                "realizado": ajustes_frete_desconto_rateio,
                "desvio": ajustes_frete_desconto_rateio,
                "desvio_pct": 0.0,
                "status": "economia" if ajustes_frete_desconto_rateio <= 0 else "excedente",
            }
        )

    total_itens_base = soma_itens_vinculados + soma_itens_avulsos + soma_itens_rateados
    cob_valor = round(((soma_itens_vinculados + soma_itens_rateados) / total_itens_base) * 100.0, 1) if total_itens_base > 0 else (100.0 if realizado_liquido_nf == 0 else 0.0)
    itens_vinculados_ou_rateados = itens_compra_vinculados_count + len(itens_compra_rateados)
    cob_itens = round((itens_vinculados_ou_rateados / itens_compra_ativos_count) * 100.0, 1) if itens_compra_ativos_count > 0 else 100.0

    teto_mat = float(proj.orcamento_materiais or 0)
    teto_mo = float(proj.orcamento_mao_obra or 0)
    teto_global = float(proj.orcamento_teto or 0)

    return {
        "projeto": {
            "id": proj.id,
            "codigo_obra": proj.codigo_obra,
            "nome": proj.nome,
            "cenario_id": cenario.id if cenario else None,
        },
        "resumo": {
            "teto_materiais_baseline": teto_mat,
            "teto_mao_obra_baseline": teto_mo,
            "teto_global_baseline": teto_global,
            "wbs_orcado_base": wbs_orcado_base,
            "wbs_aditivos": wbs_aditivos,
            "wbs_total_ativo": wbs_total_ativo,
            "realizado_itens_vinculados": soma_itens_vinculados,
            "realizado_itens_avulsos": soma_itens_avulsos,
            "realizado_itens_rateados": soma_itens_rateados,
            "ajustes_frete_desconto_rateio": ajustes_frete_desconto_rateio,
            "ajustes_esperado": ajustes_esperado,
            "fechamento_diferenca_ajustes": fechamento_diferenca_ajustes,
            "frete_rateado_fase": frete_rateado,
            "desconto_rateado_fase": desconto_rateado,
            "desconto_mantido_rateado_fase": desconto_mantido_rateado,
            "devolucoes_total": devolucoes_total,
            "realizado_liquido_nf": realizado_liquido_nf,
            "saldo_vs_wbs": round(wbs_total_ativo - realizado_liquido_nf, 2),
            "saldo_vs_teto": round(teto_mat - realizado_liquido_nf, 2),
            "itens_wbs_total": len([i for i in itens_wbs_out if i["status_item"] not in ("devolvido", "substituido")]),
            "itens_compra_total": itens_compra_ativos_count,
            "itens_compra_vinculados": itens_compra_vinculados_count,
            "itens_compra_rateados_count": len(itens_compra_rateados),
            "itens_compra_pendentes_count": len(itens_compra_pendentes),
            "cobertura_vinculo_valor_pct": cob_valor,
            "cobertura_vinculo_itens_pct": cob_itens,
        },
        "por_classe": por_classe,
        "itens_wbs": itens_wbs_out,
        "itens_compra_pendentes": itens_compra_pendentes,
        "itens_compra_rateados": itens_compra_rateados,
    }


def vincular_item_compra_wbs(
    db: Session,
    item_compra_id: str,
    item_projeto_id: Optional[str],
    classe_classificacao: Optional[str] = None,
    classe_id: Optional[int] = None,
) -> Dict[str, Any]:
    ic = db.query(ItemCompra).filter_by(id=item_compra_id).first()
    if not ic:
        raise HTTPException(status_code=404, detail="Item de compra não encontrado.")

    comp = db.query(Compra).filter_by(id=ic.compra_id).first()
    fase_ic = ic.projeto_id or (comp.projeto_id if comp else None)
    dados_antes = {
        "item_projeto_id": ic.item_projeto_id,
        "classe_id": ic.classe_id,
        "classe_classificacao": ic.classe_classificacao,
    }

    explicit_cl = None
    if classe_id is not None or (classe_classificacao and classe_classificacao.strip()):
        explicit_cl = resolve_classe(db, classe_id=classe_id, classe_nome=classe_classificacao, fallback_diversos=False)

    if item_projeto_id:
        ip = db.query(ItemProjeto).filter_by(id=item_projeto_id).first()
        if not ip:
            raise HTTPException(status_code=404, detail="Item WBS de destino não encontrado.")
        cen = db.query(Cenario).filter_by(id=ip.cenario_id).first()
        fase_ip = cen.projeto_id if cen else None
        if fase_ic and fase_ip and fase_ic != fase_ip:
            raise HTTPException(
                status_code=400,
                detail=f"Violação de fase: item da NF pertence à fase '{fase_ic}', mas item WBS pertence à fase '{fase_ip}'. Mova o item da NF primeiro.",
            )
        ic.item_projeto_id = ip.id
        if explicit_cl:
            # Precedência 1: classe explícita no payload prevalece no ItemCompra sem mutar o ItemProjeto
            ic.classe_id = explicit_cl.id
            ic.classe_classificacao = explicit_cl.nome
        else:
            # Precedência 2: herda classe do ItemProjeto vinculado
            meta = get_item_projeto_meta(db, ip)
            ic.classe_id = meta["classe_id"]
            ic.classe_classificacao = meta["classe"]
    else:
        ic.item_projeto_id = None
        if explicit_cl:
            ic.classe_id = explicit_cl.id
            ic.classe_classificacao = explicit_cl.nome

    dados_depois = {
        "item_projeto_id": ic.item_projeto_id,
        "classe_id": ic.classe_id,
        "classe_classificacao": ic.classe_classificacao,
    }

    acao_aud = "edicao_wbs_e_classe_nf" if dados_antes["item_projeto_id"] else (
        "vincular_item_compra_wbs" if item_projeto_id else "desvincular_item_compra_wbs"
    )
    db.add(
        RegistroAuditoria(
            usuario_nome="Gestor",
            papel="gestor",
            acao=acao_aud,
            entidade="item_compra",
            entidade_id=ic.id,
            detalhes={
                "projeto_id": fase_ic,
                "dados_antes": dados_antes,
                "dados_depois": dados_depois,
            },
        )
    )
    db.flush()
    return {
        "status": "sucesso",
        "item_compra_id": ic.id,
        "item_projeto_id": ic.item_projeto_id,
        "classe_id": ic.classe_id,
        "classe_classificacao": ic.classe_classificacao,
    }


def promover_item_compra_para_wbs(
    db: Session,
    item_compra_id: str,
    ambiente_id: Optional[str] = None,
    classe_nome: Optional[str] = None,
    classe_id: Optional[int] = None,
    categoria_nome: Optional[str] = None,
    tipo_nome: Optional[str] = None,
    unidade: Optional[str] = "un",
    descricao_item: Optional[str] = None,
    observacoes: Optional[str] = None,
) -> Dict[str, Any]:
    ic = db.query(ItemCompra).filter_by(id=item_compra_id).first()
    if not ic:
        raise HTTPException(status_code=404, detail="Item de compra não encontrado.")

    comp = db.query(Compra).filter_by(id=ic.compra_id).first()
    fase_id = ic.projeto_id or (comp.projeto_id if comp else None)
    if not fase_id:
        raise HTTPException(status_code=400, detail="Item de compra não possui fase/obra associada.")

    proj = db.query(Projeto).filter_by(id=fase_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Fase/obra associada não encontrada.")

    cen = _get_or_create_cenario_ativo(db, proj)
    if ambiente_id:
        amb = db.query(Ambiente).filter_by(id=ambiente_id, projeto_id=proj.id).first()
        if not amb:
            raise HTTPException(status_code=400, detail="Ambiente informado não pertence a esta fase.")
    else:
        amb = _get_or_create_ambiente_default(db, proj.id)

    mat = db.query(Material).filter_by(id=ic.material_id).first() if ic.material_id else None
    if not mat:
        mat = db.query(Material).first()
    if not mat:
        raise HTTPException(status_code=400, detail="Catálogo sem material base para referência.")

    qtd_comp = float(ic.qtd_comprada or 0)
    qtd_dev = float(ic.qtd_devolvida or 0)
    qtd_liq = max(0.01, round(qtd_comp - qtd_dev, 2))
    p_unit = round(float(ic.preco_unitario_real or 0), 2)
    desc_final = (descricao_item or ic.descricao_nf or mat.descricao or "Item Aditivo de Compra")[:250]
    cl_obj = resolve_classe(
        db,
        classe_id=classe_id,
        classe_nome=classe_nome or infer_classe_from_descricao(desc_final, db=db),
        fallback_diversos=True,
    )
    classe_final = cl_obj.nome
    forn = db.query(Fornecedor).filter_by(id=comp.fornecedor_id).first() if comp else None

    novo_ip = ItemProjeto(
        ambiente_id=amb.id,
        material_id=mat.id,
        cenario_id=cen.id,
        qtd_necessaria_liquida=Decimal(str(qtd_liq)),
        margem_perda_pct=Decimal("0.00"),
        qtd_calculada_bruta=Decimal(str(qtd_liq)),
        qtd_embalagem_fechada=1,
        preco_unitario_estimado=Decimal(str(p_unit)),
        descricao_item=desc_final,
        classe_id=cl_obj.id,
        classe_nome=classe_final,
        categoria_nome=categoria_nome or classe_final,
        tipo_nome=tipo_nome or desc_final[:120],
        unidade=(unidade or "un")[:20],
        loja_referencia=forn.nome if forn else None,
        origem_item="aditivo_compra",
        observacoes=observacoes or f"Aditivo promovido da NF {comp.numero_nf if comp else ic.compra_id}",
        status_item="ativo",
    )
    db.add(novo_ip)
    db.flush()

    ic.item_projeto_id = novo_ip.id
    ic.classe_id = cl_obj.id
    ic.classe_classificacao = classe_final

    db.add(
        RegistroAuditoria(
            usuario_nome="Gestor",
            papel="gestor",
            acao="promover_item_compra_wbs",
            entidade="item_projeto",
            entidade_id=novo_ip.id,
            detalhes={
                "projeto_id": proj.id,
                "item_compra_id": ic.id,
                "descricao": desc_final,
                "classe_id": cl_obj.id,
                "classe": classe_final,
                "valor": round(qtd_liq * p_unit, 2),
            },
        )
    )
    db.flush()

    return {
        "status": "sucesso",
        "item_projeto_id": novo_ip.id,
        "item_compra_id": ic.id,
        "classe_id": cl_obj.id,
        "classe": classe_final,
    }


def auto_conciliar_fase(
    db: Session,
    projeto_id: str,
    limiar_confianca: float = 0.75,
    promover_avulsos: bool = False,
    dry_run: bool = True,
) -> Dict[str, Any]:
    conc = get_conciliacao_fase(db, projeto_id)
    pendentes = conc["itens_compra_pendentes"]
    default_cl = get_default_diversos_classe(db).nome
    acoes: List[Dict[str, Any]] = []
    vinculados = 0
    promovidos = 0

    for pend in pendentes:
        sug_id = pend.get("sugestao_item_projeto_id")
        score = float(pend.get("score_confianca") or 0.0)
        if sug_id and score >= limiar_confianca:
            acoes.append(
                {
                    "acao": "vincular",
                    "item_compra_id": pend["item_compra_id"],
                    "descricao_nf": pend["descricao_nf"],
                    "item_projeto_id": sug_id,
                    "item_projeto_nome": pend.get("sugestao_item_nome"),
                    "score": score,
                    "valor_liquido": pend["valor_liquido"],
                }
            )
            vinculados += 1
            if not dry_run:
                vincular_item_compra_wbs(db, pend["item_compra_id"], sug_id)
        elif promover_avulsos:
            acoes.append(
                {
                    "acao": "promover_aditivo",
                    "item_compra_id": pend["item_compra_id"],
                    "descricao_nf": pend["descricao_nf"],
                    "classe": pend.get("classe_sugerida") or default_cl,
                    "score": score,
                    "valor_liquido": pend["valor_liquido"],
                }
            )
            promovidos += 1
            if not dry_run:
                promover_item_compra_para_wbs(
                    db,
                    pend["item_compra_id"],
                    classe_nome=pend.get("classe_sugerida") or default_cl,
                )

    if not dry_run:
        db.flush()

    return {
        "status": "sucesso",
        "dry_run": dry_run,
        "limiar_confianca": limiar_confianca,
        "vinculados": vinculados,
        "promovidos": promovidos,
        "pendentes_restantes": max(0, len(pendentes) - vinculados - promovidos),
        "acoes": acoes,
    }


def sincronizar_tetos_fase(
    db: Session,
    projeto_id: str,
    modo: str = "wbs_ativo",
    sincronizar_mao_obra: bool = False,
) -> Dict[str, Any]:
    proj = db.query(Projeto).filter_by(id=projeto_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Fase/projeto não encontrado.")

    conc = get_conciliacao_fase(db, projeto_id)
    resumo = conc["resumo"]
    anterior = {
        "orcamento_materiais": float(proj.orcamento_materiais or 0),
        "orcamento_mao_obra": float(proj.orcamento_mao_obra or 0),
        "orcamento_teto": float(proj.orcamento_teto or 0),
    }

    if modo == "realizado":
        novo_mat = round(float(resumo["realizado_liquido_nf"]), 2)
    elif modo == "maior_entre_wbs_e_realizado":
        novo_mat = round(max(float(resumo["wbs_total_ativo"]), float(resumo["realizado_liquido_nf"])), 2)
    else:
        novo_mat = round(float(resumo["wbs_total_ativo"]), 2)

    proj.orcamento_materiais = Decimal(str(novo_mat))

    if sincronizar_mao_obra:
        srv_vals = get_projeto_servicos_valores(db, projeto_id)
        novo_mo = round(float(srv_vals["contratado"]), 2)
        proj.orcamento_mao_obra = Decimal(str(novo_mo))
    else:
        novo_mo = float(proj.orcamento_mao_obra or 0)

    novo_teto = round(novo_mat + novo_mo, 2)
    proj.orcamento_teto = Decimal(str(novo_teto))

    novo = {
        "orcamento_materiais": novo_mat,
        "orcamento_mao_obra": round(novo_mo, 2),
        "orcamento_teto": novo_teto,
    }

    db.add(
        RegistroAuditoria(
            usuario_nome="Gestor",
            papel="gestor",
            acao="sincronizar_tetos_fase",
            entidade="projeto",
            entidade_id=proj.id,
            detalhes={"modo": modo, "sincronizar_mao_obra": sincronizar_mao_obra, "anterior": anterior, "novo": novo},
        )
    )
    db.flush()
    return {"status": "sucesso", "modo": modo, "anterior": anterior, "novo": novo}
