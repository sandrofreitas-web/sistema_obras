import json
import logging
from decimal import Decimal
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy.orm import Session

from app.models.entities import (
    Ambiente,
    Categoria,
    Cenario,
    Compra,
    ItemCompra,
    ItemProjeto,
    Material,
    Projeto,
)
from app.services.orcamento_sync_service import (
    canonical_classe,
    compute_match_score,
    infer_classe_from_descricao,
    strip_accents_lower,
)

logger = logging.getLogger(__name__)


def _ensure_material(
    db: Session,
    mat_id: str,
    descricao: str,
    fabricante: Optional[str],
    classe: str,
    tipo: str,
    unidade: str,
) -> str:
    mat = db.query(Material).filter_by(id=mat_id).first()
    if mat:
        return mat.id

    cat = db.query(Categoria).filter_by(classe=classe, tipo=tipo).first()
    if not cat:
        cat = db.query(Categoria).filter_by(classe=classe).first()

    novo = Material(
        id=mat_id,
        categoria_id=cat.id if cat else None,
        descricao=descricao[:250],
        fabricante=(fabricante or "Padrão")[:100],
        modelo_sku=descricao[:50],
        unidade_venda=(unidade or "un")[:20],
        fator_embalagem=1.0,
    )
    db.add(novo)
    db.flush()
    return novo.id


def _load_pastoral_wbs_json() -> List[Dict[str, Any]]:
    json_path = Path(__file__).resolve().parent / "seed_wbs_pastoral_icenv.json"
    if not json_path.exists():
        logger.warning(f"Arquivo {json_path} não encontrado.")
        return []
    with open(json_path, "r", encoding="utf-8") as f:
        return json.load(f)


def _seed_obra1_pastoral(db: Session) -> None:
    proj = db.query(Projeto).filter_by(id="proj-icenv-pastoral").first()
    if not proj:
        return

    cen = db.query(Cenario).filter_by(id="cenario-pastoral-std").first()
    if not cen:
        cen = db.query(Cenario).filter_by(projeto_id=proj.id, ativo=True).first()
    if not cen:
        cen = Cenario(
            id="cenario-pastoral-std",
            projeto_id=proj.id,
            nome="Detalhamento Executivo Oficial (Casa Pastoral)",
            ativo=True,
        )
        db.add(cen)
        db.flush()

    amb_default = db.query(Ambiente).filter_by(id="amb-pastoral").first()
    if not amb_default:
        amb_default = Ambiente(
            id="amb-pastoral",
            projeto_id=proj.id,
            nome="Banheiro Casa Pastoral",
            area_piso=3.30,
            area_parede=23.00,
            perimetro=7.40,
        )
        db.add(amb_default)
        db.flush()

    raw_items = _load_pastoral_wbs_json()
    for row in raw_items:
        it_id = row["id"]
        amb_id = row.get("ambienteId") or amb_default.id
        if not db.query(Ambiente).filter_by(id=amb_id).first():
            amb_id = amb_default.id

        classe = canonical_classe(row.get("classe") or "Geral")
        tipo = row.get("tipo") or row.get("categoria") or row["materialNome"][:80]
        unid = (row.get("unidade") or "un")[:20]
        mat_id = _ensure_material(
            db,
            row.get("materialId") or f"mat-{it_id}",
            row["materialNome"],
            row.get("fabricante"),
            classe,
            tipo,
            unid,
        )

        existing = db.query(ItemProjeto).filter_by(id=it_id).first()
        forced_status = "substituido" if it_id == "item-pas-acab-reg-pequeno" else "ativo"
        if not existing:
            db.add(
                ItemProjeto(
                    id=it_id,
                    ambiente_id=amb_id,
                    material_id=mat_id,
                    cenario_id=cen.id,
                    qtd_necessaria_liquida=Decimal(str(row.get("quantidadeBase") or 0)),
                    margem_perda_pct=Decimal(str(row.get("perdaTecnicaPercent") or 0)),
                    qtd_calculada_bruta=Decimal(str(row.get("quantidadeComPerda") or row.get("quantidadeBase") or 0)),
                    qtd_embalagem_fechada=1,
                    preco_unitario_estimado=Decimal(str(row.get("precoUnitario") or 0)),
                    descricao_item=row["materialNome"][:255],
                    fabricante_item=(row.get("fabricante") or "")[:120] or None,
                    classe_nome=classe,
                    categoria_nome=row.get("categoria") or classe,
                    tipo_nome=tipo[:120],
                    unidade=unid,
                    loja_referencia=row.get("lojaReferencia"),
                    origem_item="orcamento_base",
                    comprado_manual=bool(row.get("comprado", False)),
                    observacoes=row.get("observacoes"),
                    status_item=forced_status,
                )
            )
        else:
            existing.descricao_item = existing.descricao_item or row["materialNome"][:255]
            existing.fabricante_item = existing.fabricante_item or ((row.get("fabricante") or "")[:120] or None)
            existing.classe_nome = existing.classe_nome or classe
            existing.categoria_nome = existing.categoria_nome or (row.get("categoria") or classe)
            existing.tipo_nome = existing.tipo_nome or tipo[:120]
            existing.unidade = existing.unidade or unid
            existing.loja_referencia = existing.loja_referencia or row.get("lojaReferencia")
            existing.observacoes = existing.observacoes or row.get("observacoes")
            if it_id == "item-pas-acab-reg-pequeno":
                existing.status_item = "substituido"

    db.flush()

    # Mapa de de-para explícito para itens específicos da OBRA-01
    wbs_items = db.query(ItemProjeto).filter_by(cenario_id=cen.id).all()
    wbs_by_id = {it.id: it for it in wbs_items}

    explicit_rules_obra1: List[Tuple[List[str], str]] = [
        (["plafon led"], "item-pas-plafon"),
        (["tinta pintura emborrachada", "iraja tinta"], "item-pas-tinta"),
        (["saco rafia"], "item-pas-sacolixo"),
        (["tabua pinus"], "item-pas-tabuas"),
        (["lajota h8"], "item-pas-lajota"),
        (["tijolo comum"], "item-pas-tijolinho"),
        (["sarrafo pinus"], "item-pas-sarrafos"),
        (["coluna 4f"], "item-pas-colunas"),
        (["cimento todas obras", "votoran cimento"], "item-pas-cimento"),
        (["cimento caue"], "item-pas-cimento-caue-50kg"),
        (["areia media lavada"], "item-pas-areia"),
        (["pontalete pinus"], "item-pas-pontaletes"),
        (["prego c/ cab", "gerdau prego"], "item-pas-prego"),
        (["viga trelica"], "item-pas-trelica"),
        (["tijolo 11,5x14x24"], "item-pas-blocos"),
        (["pedra britada"], "item-pas-brita"),
        (["arame recozido"], "item-pas-arame"),
        (["ferro p/ constr", "ca-50"], "item-pas-ferro"),
        (["canaleta baian"], "item-pas-canaletas"),
        (["porcelanato eliane palavcorda"], "item-pas-1"),
        (["pastilha eliane java"], "item-pas-pastilha-eliane-java"),
        (["acabamento para registro pequeno"], "item-pas-acab-reg-pequeno"),
        (["veneziana 6 folhas"], "item-pas-venezianas-dormitorio"),
        (["viaplus 7000"], "item-pas-viaplus-7000"),
        (["vedacit"], "item-pas-vedacit-3-6"),
    ]

    ics = (
        db.query(ItemCompra, Compra)
        .join(Compra, ItemCompra.compra_id == Compra.id)
        .filter(ItemCompra.projeto_id == proj.id)
        .filter((Compra.tipo_documento != "devolucao_credito") | (Compra.tipo_documento.is_(None)))
        .all()
    )

    for ic, comp in ics:
        desc_low = strip_accents_lower(ic.descricao_nf)
        classe_inf = infer_classe_from_descricao(ic.descricao_nf)
        if not ic.classe_classificacao:
            ic.classe_classificacao = classe_inf

        if ic.item_projeto_id and ic.item_projeto_id in wbs_by_id:
            continue

        matched_id: Optional[str] = None
        for kws, target_ip_id in explicit_rules_obra1:
            if target_ip_id in wbs_by_id and all(k in desc_low for k in kws):
                matched_id = target_ip_id
                break

        if not matched_id:
            best_score = 0.0
            best_cand = None
            for cand in wbs_items:
                if (cand.status_item or "ativo") in ("devolvido", "substituido"):
                    continue
                sc = compute_match_score(
                    ic_desc=ic.descricao_nf or "",
                    ic_classe=classe_inf,
                    ip_desc=cand.descricao_item or "",
                    ip_classe=cand.classe_nome or "",
                    ic_unit_price=float(ic.preco_unitario_real or 0),
                    ip_unit_price=float(cand.preco_unitario_estimado or 0),
                )
                if sc > best_score:
                    best_score = sc
                    best_cand = cand
            if best_cand and best_score >= 0.58:
                matched_id = best_cand.id

        if matched_id and matched_id in wbs_by_id:
            ic.item_projeto_id = matched_id
            ip_m = wbs_by_id[matched_id]
            if ip_m.classe_nome:
                ic.classe_classificacao = ip_m.classe_nome

    db.flush()


def _seed_obra2_feminino(db: Session) -> None:
    proj = db.query(Projeto).filter_by(id="proj-icenv-masculino").first()
    if not proj:
        return

    cen = db.query(Cenario).filter_by(id="cenario-masc-std").first()
    if not cen:
        cen = db.query(Cenario).filter_by(projeto_id=proj.id, ativo=True).first()
    if not cen:
        cen = Cenario(
            id="cenario-masc-std",
            projeto_id=proj.id,
            nome="Detalhamento Executivo Oficial (Banheiro Feminino Opção 2)",
            ativo=True,
        )
        db.add(cen)
        db.flush()

    amb_bf = db.query(Ambiente).filter_by(id="amb-masculino").first()
    if not amb_bf:
        amb_bf = Ambiente(
            id="amb-masculino",
            projeto_id=proj.id,
            nome="Banheiro Feminino Igreja (Opção 2)",
            area_piso=14.25,
            area_parede=52.00,
            perimetro=15.10,
        )
        db.add(amb_bf)
        db.flush()

    amb_ext = db.query(Ambiente).filter_by(id="amb-comum-masculino").first()
    if not amb_ext:
        amb_ext = Ambiente(
            id="amb-comum-masculino",
            projeto_id=proj.id,
            nome="Área Externa & Descarte (Igreja)",
        )
        db.add(amb_ext)
        db.flush()

    # Limpar vínculos que possam apontar para os 14 itens legados item-masc-* e substituí-los
    legacy_ids = [f"item-masc-{i}" for i in range(1, 20)]
    legacy_rows = db.query(ItemProjeto).filter(ItemProjeto.id.in_(legacy_ids)).all()
    if legacy_rows:
        db.query(ItemCompra).filter(ItemCompra.item_projeto_id.in_(legacy_ids)).update(
            {"item_projeto_id": None}, synchronize_session=False
        )
        for lr in legacy_rows:
            db.delete(lr)
        db.flush()

    # WBS Canônico Banheiro Feminino Opção 2 (22 itens alinhados às especificações e NFs reais)
    itens_feminino = [
        ("item-fem-01", amb_bf.id, "mat-fem-porc-verona", "Porcelanato Portinari Verona SGR Nat 90x90", "Portinari", "Revestimento", "Piso", "Porcelanato Retificado 90x90", "m²", 14.70, 10.0, 16.20, 93.47, "Telhanorte"),
        ("item-fem-02", amb_bf.id, "mat-fem-rev-glacial", "Revestimento Parede Incepa Glacial Snow Acetinado Retificado 32x59", "Incepa", "Revestimento", "Parede", "Revestimento Cerâmico 32x59", "m²", 51.00, 10.0, 56.16, 46.69, "Telhanorte"),
        ("item-fem-03", amb_bf.id, "mat-fem-ac3-portokoll", "Argamassa AC-III Externa Cinza Super Power 20kg Portokoll", "Portokoll", "Revestimento", "Argamassas e Rejuntes", "Argamassa AC-III 20kg", "sc", 21.0, 0.0, 21.0, 34.52, "Telhanorte"),
        ("item-fem-04", amb_bf.id, "mat-fem-rej-portokoll", "Rejunte Acrílico 1kg Portokoll / Quartzolit (Branco / Cinza Ártico / Palha)", "Portokoll / Quartzolit", "Revestimento", "Argamassas e Rejuntes", "Rejunte Acrílico 1kg", "un", 9.0, 0.0, 9.0, 40.65, "Telhanorte"),
        ("item-fem-05", amb_bf.id, "mat-fem-espacador", "Espaçador Nivelador 1,0mm Smart Cor (pacotes)", "Smart Cor / Cortag", "Revestimento", "Acessórios de Assentamento", "Espaçador Nivelador 1mm", "pct", 2.0, 0.0, 2.0, 49.50, "Telhanorte"),
        ("item-fem-06", amb_bf.id, "mat-fem-bacia-celite", "Kit Bacia Sanitária c/ Caixa Acoplada Celite Elite Branca", "Celite", "Louças & Metais", "Louças Sanitárias", "Bacia c/ Caixa Acoplada", "cj", 3.0, 0.0, 3.0, 1094.70, "Telhanorte"),
        ("item-fem-07", amb_bf.id, "mat-fem-cuba-kohler", "Cuba de Apoio Quadrada Kohler Taut 1F 41cm Branca", "Kohler", "Louças & Metais", "Louças Sanitárias", "Cuba de Apoio", "un", 3.0, 0.0, 3.0, 469.90, "Telhanorte"),
        ("item-fem-08", amb_bf.id, "mat-fem-torn-definit", "Torneira Lavatório Bica Baixa Mesa Definit Cromada", "Docol / Leroy", "Louças & Metais", "Metais Sanitários", "Torneira Lavatório", "un", 3.0, 0.0, 3.0, 510.53, "Leroy Merlin"),
        ("item-fem-09", amb_bf.id, "mat-fem-ralo-linear", "Ralo Linear 70cm Flat Grelha Branca", "CB / Tigre", "Louças & Metais", "Metais Sanitários", "Ralo Linear 70cm", "un", 1.0, 0.0, 1.0, 187.05, "Telhanorte"),
        ("item-fem-10", amb_bf.id, "mat-fem-grelha-150", "Grelha Redonda Inox 150mm + Porta-grelha Prata Tigre", "Tigre", "Louças & Metais", "Metais Sanitários", "Grelha e Porta-grelha 150mm", "cj", 1.0, 0.0, 1.0, 113.80, "Telhanorte"),
        ("item-fem-11", amb_bf.id, "mat-fem-hid-pvc", "Tubulações e Conexões PVC Água Fria / Esgoto (50/40/25/100mm) + Bases Deca", "Tigre / Deca", "Hidráulica", "Tubulações e Conexões", "Kit Tubos, Conexões e Bases", "lote", 1.0, 0.0, 1.0, 1113.02, "Depósito Zumkeller / Longametragem"),
        ("item-fem-12", amb_bf.id, "mat-fem-elet-cabos", "Cabos Flexíveis (2,5 / 4,0 / 6,0 / 10mm²) + Eletroduto DN25 + Aterramento", "SIL / Force", "Elétrica", "Fios e Cabos", "Kit Cabos e Eletrodutos", "lote", 1.0, 0.0, 1.0, 1062.52, "Andra / 4A / Telhanorte"),
        ("item-fem-13", amb_bf.id, "mat-fem-elet-qdc", "Centro Embutir 36 Disjuntores DIN + DR 4P 63A + Disjuntores + Barramento Steck", "Steck / Andra", "Elétrica", "Dispositivos e Quadros", "QDC e Proteção Elétrica", "lote", 1.0, 0.0, 1.0, 1047.78, "Andra / 4A"),
        ("item-fem-14", amb_bf.id, "mat-fem-cimento", "Cimento CP-II 50kg Todas Obras Votoran", "Votoran", "Bruto / Estrutura", "Básicos de Obra", "Cimento CP-II 50kg", "sc", 6.0, 0.0, 6.0, 45.90, "Depósito Zumkeller / JER"),
        ("item-fem-15", amb_bf.id, "mat-fem-areia", "Areia Média Lavada Saco 20kg (Contrapiso e Emboço)", "São Victor / JER", "Bruto / Estrutura", "Básicos de Obra", "Areia Média Saco 20kg", "sc", 80.0, 0.0, 80.0, 6.50, "Depósito Zumkeller / JER"),
        ("item-fem-16", amb_bf.id, "mat-fem-lona", "Lona Plástica Preta 4x10m (Proteção e Obra)", "Generico", "Bruto / Estrutura", "Básicos de Obra", "Lona Plástica", "un", 2.0, 0.0, 2.0, 31.81, "Leroy Merlin"),
        ("item-fem-17", amb_bf.id, "mat-fem-imperm", "Impermeabilizante Flexível Polimérico Viaplus 1000/7000 (Cx 18kg)", "Viapol", "Bruto / Estrutura", "Impermeabilização", "Impermeabilizante Flexível", "cx", 2.0, 0.0, 2.0, 220.00, "Obramax / Telhanorte"),
        ("item-fem-18", amb_bf.id, "mat-fem-pintura", "Tinta Acrílica Luxens 3,6L + Fita Crepe + Limpador Pós-Obra 1L", "Luxens / Tekbond", "Pintura", "Tintas e Complementos", "Kit Pintura e Acabamento", "lote", 1.0, 0.0, 1.0, 271.35, "Leroy Merlin / Telhanorte"),
        ("item-fem-19", amb_bf.id, "mat-fem-marm-ts", "Divisórias Cabines TS 10mm (3 WC + 1 Chuveiro) + Bancada Granito 2,07m (3 Cubas)", "Marmoraria / TS", "Marmoraria & Divisórias", "Divisórias e Bancadas", "Divisórias TS e Bancada Granito", "lote", 1.0, 0.0, 1.0, 2600.00, "Marmoraria Especializada"),
        ("item-fem-20", amb_bf.id, "mat-fem-gesso", "Forro Gesso Acartonado RU (Resistente à Umidade) e Perfis F530", "Placo / Knauf", "Gesso & Drywall", "Forros", "Forro Gesso RU", "lote", 1.0, 0.0, 1.0, 750.00, "Obramax"),
        ("item-fem-21", amb_ext.id, "mat-fem-cacamba", "Caçamba Estacionária para Entulho 5m³ / Descarte", "Caçambas União", "Caçambas & Serviços Preliminares", "Descarte", "Caçamba 5m³", "un", 1.0, 0.0, 1.0, 450.00, "Locabem / União"),
    ]

    for (
        it_id, amb_id, mat_id, desc, fab, classe, cat_nome, tipo, unid, q_liq, perda, q_bruta, p_unit, loja
    ) in itens_feminino:
        resolved_mat_id = _ensure_material(db, mat_id, desc, fab, classe, tipo, unid)
        existing = db.query(ItemProjeto).filter_by(id=it_id).first()
        if not existing:
            db.add(
                ItemProjeto(
                    id=it_id,
                    ambiente_id=amb_id,
                    material_id=resolved_mat_id,
                    cenario_id=cen.id,
                    qtd_necessaria_liquida=Decimal(str(q_liq)),
                    margem_perda_pct=Decimal(str(perda)),
                    qtd_calculada_bruta=Decimal(str(q_bruta)),
                    qtd_embalagem_fechada=1,
                    preco_unitario_estimado=Decimal(str(p_unit)),
                    descricao_item=desc,
                    fabricante_item=fab,
                    classe_nome=classe,
                    categoria_nome=cat_nome,
                    tipo_nome=tipo,
                    unidade=unid,
                    loja_referencia=loja,
                    origem_item="orcamento_base",
                    status_item="ativo",
                )
            )
    db.flush()

    # Conciliar os 41 ItemCompra de OBRA-02
    rules_obra2: List[Tuple[List[str], str]] = [
        (["portinari verona"], "item-fem-01"),
        (["incepa glacial", "glac snow"], "item-fem-02"),
        (["argamassa ac-iii", "portokoll"], "item-fem-03"),
        (["rejunte acrilico", "rej acrilico"], "item-fem-04"),
        (["espacador nivelador"], "item-fem-05"),
        (["kit bacia", "celite elite"], "item-fem-06"),
        (["cuba ap", "kohler"], "item-fem-07"),
        (["torn lv", "definit"], "item-fem-08"),
        (["ralo linear"], "item-fem-09"),
        (["grelha redonda", "porta grelha", "porta-grelha"], "item-fem-10"),
        (["tubulacoes", "base reg", "luva esgoto", "juncao esgoto", "tubos esgoto"], "item-fem-11"),
        (["cabo flex", "eletroduto", "haste aterramento"], "item-fem-12"),
        (["centro embutir", "disjuntor", "interruptor dr", "barramento steck"], "item-fem-13"),
        (["cimento votoran"], "item-fem-14"),
        (["areia media", "30 sc areia"], "item-fem-15"),
        (["lona plastica"], "item-fem-16"),
        (["tint pre", "limpador pos-obra", "fita crepe", "arredondamento pedido"], "item-fem-18"),
    ]

    wbs_fem = {it.id: it for it in db.query(ItemProjeto).filter_by(cenario_id=cen.id).all()}
    ics_o2 = (
        db.query(ItemCompra, Compra)
        .join(Compra, ItemCompra.compra_id == Compra.id)
        .filter(ItemCompra.projeto_id == proj.id)
        .filter((Compra.tipo_documento != "devolucao_credito") | (Compra.tipo_documento.is_(None)))
        .all()
    )
    for ic, comp in ics_o2:
        desc_low = strip_accents_lower(ic.descricao_nf)
        if not ic.classe_classificacao:
            ic.classe_classificacao = infer_classe_from_descricao(ic.descricao_nf)
        if ic.item_projeto_id and ic.item_projeto_id in wbs_fem:
            continue
        for kws, target_id in rules_obra2:
            if target_id in wbs_fem and any(k in desc_low for k in kws):
                ic.item_projeto_id = target_id
                ic.classe_classificacao = wbs_fem[target_id].classe_nome
                break
    db.flush()


def _seed_obra3_contrapiso(db: Session) -> None:
    proj = db.query(Projeto).filter_by(id="proj-icenv-contrapiso").first()
    if not proj:
        return

    amb = db.query(Ambiente).filter_by(id="amb-contrapiso-garagem").first()
    if not amb:
        amb = db.query(Ambiente).filter_by(projeto_id=proj.id).first()
    if not amb:
        amb = Ambiente(
            id="amb-contrapiso-garagem",
            projeto_id=proj.id,
            nome="Garagem e Quintal",
            area_piso=65.00,
            area_parede=0.00,
            perimetro=34.00,
        )
        db.add(amb)
        db.flush()

    cen = db.query(Cenario).filter_by(projeto_id=proj.id, ativo=True).first()
    if not cen:
        cen = db.query(Cenario).filter_by(projeto_id=proj.id).first()
    if not cen:
        cen = Cenario(
            id="cenario-proj-icenv-contrapiso-std",
            projeto_id=proj.id,
            nome="Cenário Executivo Padrão",
            ativo=True,
        )
        db.add(cen)
        db.flush()

    itens_cp = [
        ("item-contrapiso-01", "mat-cp-tubo-esg75", "Tubo PVC Esgoto 75mm Krona", "Krona", "Hidráulica", "Tubulações e Conexões", "Tubo PVC Esgoto 75mm", "un", 9.0, 20.59),  # gitleaks:allow
        ("item-contrapiso-02", "mat-cp-joelho-75", "Joelho 45° Esgoto Primário DN 75 Krona", "Krona", "Hidráulica", "Tubulações e Conexões", "Joelho 45° DN 75", "un", 1.0, 7.73),  # gitleaks:allow
        ("item-contrapiso-03", "mat-cp-cimento", "Cimento Votoran Todas Obras 50kg CP-II", "Votoran", "Bruto / Estrutura", "Básicos de Obra", "Cimento CP-II 50kg", "sc", 15.0, 45.90),
        ("item-contrapiso-04", "mat-cp-areia", "Areia Média Lavada (m³)", "Depósito Zumkeller", "Bruto / Estrutura", "Básicos de Obra", "Areia Média Lavada", "m³", 3.0, 253.47),
        ("item-contrapiso-05", "mat-cp-malha", "Malha Leve Ferro 20x20 2x3m EQ45", "Gerdau / EQ45", "Bruto / Estrutura", "Aço / Armação", "Malha Ferro 20x20", "un", 14.0, 49.00),
    ]

    wbs_cp: Dict[str, ItemProjeto] = {}
    for it_id, mat_id, desc, fab, classe, cat_nome, tipo, unid, qtd, p_unit in itens_cp:
        resolved_mat_id = _ensure_material(db, mat_id, desc, fab, classe, tipo, unid)
        existing = db.query(ItemProjeto).filter_by(id=it_id).first()
        if not existing:
            existing = ItemProjeto(
                id=it_id,
                ambiente_id=amb.id,
                material_id=resolved_mat_id,
                cenario_id=cen.id,
                qtd_necessaria_liquida=Decimal(str(qtd)),
                margem_perda_pct=Decimal("0.00"),
                qtd_calculada_bruta=Decimal(str(qtd)),
                qtd_embalagem_fechada=1,
                preco_unitario_estimado=Decimal(str(p_unit)),
                descricao_item=desc,
                fabricante_item=fab,
                classe_nome=classe,
                categoria_nome=cat_nome,
                tipo_nome=tipo,
                unidade=unid,
                loja_referencia="Depósito Zumkeller",
                origem_item="orcamento_base",
                observacoes="Material contrapiso garagem e quintal (PED-282460)",
                status_item="ativo",
            )
            db.add(existing)
            db.flush()
        wbs_cp[it_id] = existing

    rules_cp = [
        ("tubo pvc esg 75", "item-contrapiso-01"),
        ("joelho 45", "item-contrapiso-02"),
        ("cimento", "item-contrapiso-03"),
        ("areia media", "item-contrapiso-04"),
        ("malha leve", "item-contrapiso-05"),
    ]
    ics_o3 = (
        db.query(ItemCompra, Compra)
        .join(Compra, ItemCompra.compra_id == Compra.id)
        .filter(ItemCompra.projeto_id == proj.id)
        .all()
    )
    for ic, _ in ics_o3:
        dl = strip_accents_lower(ic.descricao_nf)
        for kw, tid in rules_cp:
            if kw in dl and tid in wbs_cp:
                ic.item_projeto_id = tid
                ic.classe_classificacao = wbs_cp[tid].classe_nome
                break

    # Atualizar tetos oficiais da OBRA-03 conforme aprovado
    proj.orcamento_materiais = Decimal("2200.00")
    proj.orcamento_mao_obra = Decimal("4800.00")
    proj.orcamento_teto = Decimal("7000.00")
    db.flush()


def seed_conciliacao_icenv(db: Session) -> None:
    """
    Executa saneamento e conciliação idempotente de Orçamento (WBS) x Compras nas 3 fases ICENV:
    - OBRA-01 (Casa Pastoral): 94 itens baseline + de-para dos 110 itens de NF
    - OBRA-02 (Banheiro Feminino Opção 2): substituição dos 14 itens legados por WBS Feminino + vínculo das 41 compras
    - OBRA-03 (Contrapiso Garagem e Quintal): ambiente + 5 itens WBS + 100% vínculo PED-282460 + tetos 2200 / 7000
    """
    _seed_obra1_pastoral(db)
    _seed_obra2_feminino(db)
    _seed_obra3_contrapiso(db)
    db.commit()
    logger.info("Conciliação WBS x Compras ICENV (OBRA-01, OBRA-02, OBRA-03) aplicada.")
