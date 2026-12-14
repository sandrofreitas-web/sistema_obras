from datetime import date
from decimal import Decimal
import pytest

from app.db.migrations_unicas import run_m001_taxonomia_unica_e_saneamento_icenv
from app.models.entities import (
    Ambiente,
    Categoria,
    Cenario,
    ClasseMaterial,
    Cliente,
    Compra,
    Fornecedor,
    ItemCompra,
    ItemProjeto,
    Material,
    MigracaoAplicada,
    NfAlocacaoFase,
    Projeto,
    RegistroAuditoria,
)
from app.services.devolucao_service import registrar_devolucao_compra
from app.services.nf_split_service import apply_nf_split
from app.services.orcamento_sync_service import (
    get_conciliacao_fase,
    infer_classe_from_descricao,
    vincular_item_compra_wbs,
)
from app.services.taxonomia_service import ensure_taxonomia_canonica, get_classes_ordered, resolve_classe


def _seed_two_phases(db):
    cli = Cliente(id="cli-t", nome="Cliente Teste", tipo="Institucional")
    forn = Fornecedor(nome="Loja Teste")
    db.add_all([cli, forn])
    db.flush()
    p1 = Projeto(id="fase-1", cliente_id="cli-t", nome="Fase 1", codigo_obra="OBRA-01", orcamento_teto=10000, orcamento_materiais=8000, orcamento_mao_obra=2000)
    p2 = Projeto(id="fase-2", cliente_id="cli-t", nome="Fase 2", codigo_obra="OBRA-02", orcamento_teto=10000, orcamento_materiais=8000, orcamento_mao_obra=2000)
    amb1 = Ambiente(id="amb-1", projeto_id="fase-1", nome="Banheiro 1")
    amb2 = Ambiente(id="amb-2", projeto_id="fase-2", nome="Banheiro 2")
    cen1 = Cenario(id="cen-1", projeto_id="fase-1", nome="Padrão 1", ativo=True)
    cen2 = Cenario(id="cen-2", projeto_id="fase-2", nome="Padrão 2", ativo=True)
    cl_div = resolve_classe(db, classe_nome="Materiais Diversos", fallback_diversos=True)
    cl_pint = resolve_classe(db, classe_nome="Pintura")
    cat_div = Categoria(classe_id=cl_div.id, classe=cl_div.nome, tipo="Insumos Diversos", unidade_padrao="un")
    cat_pint = Categoria(classe_id=cl_pint.id, classe=cl_pint.nome, tipo="Tintas", unidade_padrao="un")
    db.add_all([p1, p2, amb1, amb2, cen1, cen2, cat_div, cat_pint])
    db.flush()
    mat_div = Material(id="mat-div", categoria_id=cat_div.id, descricao="Verba Materiais Diversos", unidade_venda="un")
    mat_pint = Material(id="mat-pint", categoria_id=cat_pint.id, descricao="Massa Acrílica Coral", unidade_venda="un")
    db.add_all([mat_div, mat_pint])
    db.flush()
    return cli, forn, p1, p2, amb1, amb2, cen1, cen2, cl_div, cl_pint, mat_div, mat_pint, cat_div


def test_m001_idempotente_e_no_op_db_limpo(db_session):
    # Executa m001 em DB limpo -> deve popular 11 classes, 5 categorias das novas classes e gravar MigracaoAplicada
    out1 = run_m001_taxonomia_unica_e_saneamento_icenv(db_session)
    assert out1["status"] == "applied"
    classes = get_classes_ordered(db_session)
    assert len(classes) == 11
    assert [c.nome for c in classes][6] == "Esquadrias & Vidraçaria"
    assert classes[-1].nome == "Materiais Diversos" and classes[-1].eh_diversos is True

    # Segunda execução deve ser no-op (already_applied)
    out2 = run_m001_taxonomia_unica_e_saneamento_icenv(db_session)
    assert out2["status"] == "already_applied"


def test_m001_corrige_icenv_veneziana_e_massa_coral(db_session):
    _, forn, p1, _, amb1, _, cen1, _, _, _, mat_div, mat_pint, _ = _seed_two_phases(db_session)
    cl_cac = resolve_classe(db_session, classe_nome="Caçambas & Serviços")
    cl_louc = resolve_classe(db_session, classe_nome="Louças & Metais")
    ip_ven = ItemProjeto(
        id="item-pas-venezianas-dormitorio", ambiente_id=amb1.id, material_id=mat_div.id, cenario_id=cen1.id,
        qtd_necessaria_liquida=1, qtd_calculada_bruta=1, preco_unitario_estimado=500,
        descricao_item="Veneziana Alumínio", classe_nome="Marmoraria & Divisórias",
    )
    ip_cac = ItemProjeto(
        id="item-pas-13", ambiente_id=amb1.id, material_id=mat_div.id, cenario_id=cen1.id,
        qtd_necessaria_liquida=1, qtd_calculada_bruta=1, preco_unitario_estimado=400,
        descricao_item="Caçamba 5m³", classe_nome="Caçambas & Serviços",
    )
    ip_torn = ItemProjeto(
        id="item-pas-6", ambiente_id=amb1.id, material_id=mat_div.id, cenario_id=cen1.id,
        qtd_necessaria_liquida=1, qtd_calculada_bruta=1, preco_unitario_estimado=200,
        descricao_item="Torneira", classe_id=cl_louc.id, classe_nome=cl_louc.nome,
    )
    comp = Compra(id="comp-ov", cliente_id="cli-t", projeto_id=p1.id, fornecedor_id=forn.id, numero_nf="OV-1918242567", data_compra=date(2026, 11, 10), valor_total=1200)
    ic_ven = ItemCompra(id="ic-ven", compra_id="comp-ov", projeto_id=p1.id, material_id=mat_div.id, item_projeto_id="item-pas-13", descricao_nf="VENEZIANA 6 FOLHAS", qtd_comprada=2, preco_unitario_real=600, classe_classificacao="Caçambas & Serviços")
    ic_massa = ItemCompra(id="ic-massa", compra_id="comp-ov", projeto_id=p1.id, material_id=mat_pint.id, item_projeto_id="item-pas-6", descricao_nf="Massa Acrílica Coral 25kg", qtd_comprada=1, preco_unitario_real=150, classe_id=cl_louc.id, classe_classificacao="Louças & Metais")
    db_session.add_all([ip_ven, ip_cac, ip_torn, comp, ic_ven, ic_massa])
    db_session.commit()

    run_m001_taxonomia_unica_e_saneamento_icenv(db_session)
    db_session.refresh(ip_ven)
    db_session.refresh(ic_ven)
    db_session.refresh(ic_massa)
    assert ip_ven.classe_nome == "Esquadrias & Vidraçaria"
    assert ic_ven.item_projeto_id == "item-pas-venezianas-dormitorio"
    assert ic_ven.classe_classificacao == "Esquadrias & Vidraçaria"
    assert ic_massa.item_projeto_id is None
    assert ic_massa.classe_classificacao == "Pintura"


def test_rateio_percentual_soma_exata(db_session):
    _, forn, p1, p2, amb1, _, cen1, _, _, cl_pint, _, mat_pint, _ = _seed_two_phases(db_session)
    ip1 = ItemProjeto(
        id="ip-rateio-old", ambiente_id=amb1.id, material_id=mat_pint.id, cenario_id=cen1.id,
        qtd_necessaria_liquida=1, qtd_calculada_bruta=1, preco_unitario_estimado=500,
        descricao_item="Tinta Base", classe_id=cl_pint.id, classe_nome=cl_pint.nome,
    )
    comp = Compra(
        id="comp-split", cliente_id="cli-t", projeto_id=p1.id, fornecedor_id=forn.id,
        numero_nf="NF-SPLIT-01", data_compra=date(2026, 12, 1),
        valor_total=Decimal("1000.00"), valor_frete=Decimal("100.00"), valor_desconto_geral=Decimal("50.00"),
    )
    ic = ItemCompra(
        id="ic-split-1", compra_id=comp.id, projeto_id=p1.id, material_id=mat_pint.id,
        item_projeto_id=ip1.id, descricao_nf="Massa Acrílica Premium",
        qtd_comprada=Decimal("10.00"), preco_unitario_real=Decimal("95.00"),
        classe_id=cl_pint.id, classe_classificacao=cl_pint.nome,
    )
    db_session.add_all([ip1, comp, ic])
    db_session.flush()

    apply_nf_split(
        db_session,
        comp,
        "percentual",
        [
            {"projeto_id": p1.id, "percentual_alocado": 60.0},
            {"projeto_id": p2.id, "percentual_alocado": 40.0},
        ],
    )
    db_session.commit()
    db_session.refresh(ic)
    assert ic.item_projeto_id is None  # Limpo ao trocar para rateio percentual multi-fase

    c1 = get_conciliacao_fase(db_session, p1.id)
    c2 = get_conciliacao_fase(db_session, p2.id)
    assert c1["resumo"]["realizado_liquido_nf"] == 600.00
    assert c2["resumo"]["realizado_liquido_nf"] == 400.00
    assert c1["resumo"]["realizado_itens_rateados"] == 570.00
    assert c2["resumo"]["realizado_itens_rateados"] == 380.00
    assert c1["resumo"]["ajustes_frete_desconto_rateio"] == 30.00  # 60% de (100 - 50)
    assert c2["resumo"]["ajustes_frete_desconto_rateio"] == 20.00  # 40% de (100 - 50)
    assert abs(c1["resumo"]["fechamento_diferenca_ajustes"]) <= 0.02
    assert abs(c2["resumo"]["fechamento_diferenca_ajustes"]) <= 0.02


def test_devolucao_parcial_com_desconto_e_split(db_session):
    _, forn, p1, p2, _, _, _, _, _, cl_pint, _, mat_pint, _ = _seed_two_phases(db_session)
    comp = Compra(
        id="comp-dev", cliente_id="cli-t", projeto_id=p1.id, fornecedor_id=forn.id,
        numero_nf="NF-DEV-01", data_compra=date(2026, 12, 2),
        valor_total=Decimal("900.00"), valor_frete=Decimal("0.00"), valor_desconto_geral=Decimal("100.00"),
    )
    ic = ItemCompra(
        id="ic-dev-1", compra_id=comp.id, projeto_id=p1.id, material_id=mat_pint.id,
        descricao_nf="Tinta 18L", qtd_comprada=Decimal("2.00"), preco_unitario_real=Decimal("500.00"),
        classe_id=cl_pint.id, classe_classificacao=cl_pint.nome,
    )
    db_session.add_all([comp, ic])
    db_session.flush()
    apply_nf_split(
        db_session, comp, "percentual",
        [{"projeto_id": p1.id, "percentual_alocado": 50.0}, {"projeto_id": p2.id, "percentual_alocado": 50.0}],
    )
    db_session.flush()

    # Devolução parcial de 1 unidade (bruto 500 - desc prop 50 = 450 liquido) -> espelhado 50/50 entre p1 e p2
    registrar_devolucao_compra(
        db_session, compra_id=comp.id, modalidade="credito_loja",
        itens=[{"item_compra_id": ic.id, "qtd_devolvida": 1.0, "atualizar_wbs": False}],
    )
    db_session.commit()

    c1 = get_conciliacao_fase(db_session, p1.id)
    c2 = get_conciliacao_fase(db_session, p2.id)
    assert c1["resumo"]["realizado_liquido_nf"] == 225.00
    assert c2["resumo"]["realizado_liquido_nf"] == 225.00
    assert c1["resumo"]["realizado_itens_rateados"] == 250.00  # 50% de (1 * 500)
    assert c1["resumo"]["desconto_mantido_rateado_fase"] == 25.00  # 50% do desconto da unidade mantida
    assert abs(c1["resumo"]["fechamento_diferenca_ajustes"]) <= 0.02
    assert abs(c2["resumo"]["fechamento_diferenca_ajustes"]) <= 0.02


def test_vinculo_n_para_1_materiais_diversos_e_fallback(db_session):
    _, forn, p1, _, amb1, _, cen1, _, cl_div, _, mat_div, _, _ = _seed_two_phases(db_session)
    assert infer_classe_from_descricao("ITEM DESCONHECIDO XYZ 123", db=db_session) == "Materiais Diversos"

    ip_div = ItemProjeto(
        id="ip-div-1", ambiente_id=amb1.id, material_id=mat_div.id, cenario_id=cen1.id,
        qtd_necessaria_liquida=1, qtd_calculada_bruta=1, preco_unitario_estimado=300,
        descricao_item="Provisão Materiais Diversos", classe_id=cl_div.id, classe_nome=cl_div.nome,
    )
    comp = Compra(id="comp-div", cliente_id="cli-t", projeto_id=p1.id, fornecedor_id=forn.id, numero_nf="NF-DIV", data_compra=date(2026, 12, 3), valor_total=120)
    ic1 = ItemCompra(id="ic-d1", compra_id=comp.id, projeto_id=p1.id, material_id=mat_div.id, descricao_nf="Parafuso", qtd_comprada=1, preco_unitario_real=45, classe_id=cl_div.id, classe_classificacao=cl_div.nome)
    ic2 = ItemCompra(id="ic-d2", compra_id=comp.id, projeto_id=p1.id, material_id=mat_div.id, descricao_nf="Fita Isolante", qtd_comprada=1, preco_unitario_real=75, classe_id=cl_div.id, classe_classificacao=cl_div.nome)
    db_session.add_all([ip_div, comp, ic1, ic2])
    db_session.flush()
    apply_nf_split(db_session, comp, "unico", [{"projeto_id": p1.id}])

    vincular_item_compra_wbs(db_session, ic1.id, ip_div.id)
    vincular_item_compra_wbs(db_session, ic2.id, ip_div.id)
    db_session.commit()

    conc = get_conciliacao_fase(db_session, p1.id)
    wbs_row = next(x for x in conc["itens_wbs"] if x["id"] == ip_div.id)
    assert wbs_row["valor_realizado_liquido"] == 120.00
    assert len(wbs_row["compras_vinculadas"]) == 2


def test_edicao_wbs_precedencia_e_guards(client, db_session):
    _, forn, p1, p2, amb1, _, cen1, _, cl_div, cl_pint, mat_div, mat_pint, cat_div = _seed_two_phases(db_session)
    cl_esq = resolve_classe(db_session, classe_nome="Esquadrias & Vidraçaria")
    ip1 = ItemProjeto(
        id="ip-wbs-1", ambiente_id=amb1.id, material_id=mat_div.id, cenario_id=cen1.id,
        qtd_necessaria_liquida=1, qtd_calculada_bruta=1, preco_unitario_estimado=100,
        descricao_item="Item Base", classe_id=cl_div.id, classe_nome=cl_div.nome,
    )
    comp = Compra(id="comp-w", cliente_id="cli-t", projeto_id=p2.id, fornecedor_id=forn.id, numero_nf="NF-W", data_compra=date(2026, 12, 4), valor_total=100)
    ic_p2 = ItemCompra(id="ic-p2", compra_id=comp.id, projeto_id=p2.id, material_id=mat_div.id, descricao_nf="Item Fase 2", qtd_comprada=1, preco_unitario_real=100)
    comp1 = Compra(id="comp-w1", cliente_id="cli-t", projeto_id=p1.id, fornecedor_id=forn.id, numero_nf="NF-W1", data_compra=date(2026, 12, 4), valor_total=100)
    ic_p1 = ItemCompra(id="ic-p1", compra_id=comp1.id, projeto_id=p1.id, material_id=mat_pint.id, descricao_nf="Item Fase 1", qtd_comprada=1, preco_unitario_real=100)
    db_session.add_all([ip1, comp, ic_p2, comp1, ic_p1])
    db_session.commit()

    # Cross-phase deve retornar 400
    r_cross = client.patch(f"/api/v2/financeiro/itens-compra/{ic_p2.id}/vincular-wbs", json={"item_projeto_id": ip1.id})
    assert r_cross.status_code == 400

    # Vincular com classe explícita deve prevalecer no ItemCompra sem mutar o ItemProjeto
    r_ok = client.patch(
        f"/api/v2/financeiro/itens-compra/{ic_p1.id}/vincular-wbs",
        json={"item_projeto_id": ip1.id, "classe_id": cl_esq.id},
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["classe_classificacao"] == "Esquadrias & Vidraçaria"
    db_session.refresh(ip1)
    assert ip1.classe_id == cl_div.id  # ItemProjeto preservado

    # Desvincular enviando null + nova classe deve gravar auditoria e atualizar
    r_un = client.patch(
        f"/api/v2/financeiro/itens-compra/{ic_p1.id}/vincular-wbs",
        json={"item_projeto_id": None, "classe_id": cl_pint.id},
    )
    assert r_un.status_code == 200
    assert r_un.json()["item_projeto_id"] is None
    assert r_un.json()["classe_id"] == cl_pint.id

    # Guard 409 ao deletar categoria/material em uso
    r_cat_409 = client.delete(f"/api/v2/suprimentos/taxonomia/categorias/{cat_div.id}")
    assert r_cat_409.status_code == 409
    r_mat_409 = client.delete(f"/api/v2/suprimentos/materiais/{mat_div.id}")
    assert r_mat_409.status_code == 409

    # Verificar RegistroAuditoria gravado
    aud = db_session.query(RegistroAuditoria).filter_by(entidade="item_compra", entidade_id=ic_p1.id).all()
    assert len(aud) >= 2


def test_relatorio_executivo_json_single_multi_e_validacao(client, db_session):
    from app.models.entities import ServicoAlocacaoFase, ServicoMaoObra

    _, forn, p1, p2, amb1, amb2, cen1, cen2, cl_div, cl_pint, mat_div, mat_pint, _ = _seed_two_phases(db_session)
    # Outro cliente para testar bloqueio cross-client
    cli2 = Cliente(id="cli-2", nome="Outro Cliente")
    p_other = Projeto(id="fase-outro", cliente_id="cli-2", nome="Outra Obra", codigo_obra="OUT-01")
    db_session.add_all([cli2, p_other])

    ip1 = ItemProjeto(id="ip-rel-1", ambiente_id=amb1.id, material_id=mat_pint.id, cenario_id=cen1.id, qtd_necessaria_liquida=1, qtd_calculada_bruta=1, preco_unitario_estimado=600, descricao_item="Tinta 1", classe_id=cl_pint.id, classe_nome=cl_pint.nome)
    ip2 = ItemProjeto(id="ip-rel-2", ambiente_id=amb2.id, material_id=mat_div.id, cenario_id=cen2.id, qtd_necessaria_liquida=1, qtd_calculada_bruta=1, preco_unitario_estimado=400, descricao_item="Item 2", classe_id=cl_div.id, classe_nome=cl_div.nome)
    comp = Compra(id="comp-rel-1", cliente_id="cli-t", projeto_id=p1.id, fornecedor_id=forn.id, numero_nf="NF-REL-100", data_compra=date(2026, 12, 5), valor_total=Decimal("1000.00"))
    ic_rat = ItemCompra(id="ic-rel-1", compra_id=comp.id, projeto_id=p1.id, material_id=mat_pint.id, descricao_nf="Massa & Rolo <Extra>", qtd_comprada=1, preco_unitario_real=1000, classe_id=cl_pint.id, classe_classificacao=cl_pint.nome)
    srv = ServicoMaoObra(id="srv-rel-1", cliente_id="cli-t", projeto_id=p1.id, prestador_nome="Wagner & Filhos", escopo_etapa="Pintura Geral", titulo="Pintura Fase 1", categoria="Pintura", valor_contratado=Decimal("2000.00"), valor_pago_acumulado=Decimal("2000.00"), status="Concluído")
    db_session.add_all([ip1, ip2, comp, ic_rat, srv])
    db_session.flush()
    apply_nf_split(db_session, comp, "percentual", [{"projeto_id": p1.id, "percentual_alocado": 60.0}, {"projeto_id": p2.id, "percentual_alocado": 40.0}])
    db_session.add(ServicoAlocacaoFase(servico_id=srv.id, projeto_id=p1.id, criterio_split="unico", percentual_alocado=100, valor_alocado=2000))
    db_session.commit()

    # Sem parâmetros -> 400
    assert client.get("/api/v2/relatorios/executivo").status_code == 400
    # Cross-client -> 400
    assert client.get(f"/api/v2/relatorios/executivo?projeto_ids={p1.id},{p_other.id}").status_code == 400

    # Seleção multi-fase (1 NF deduplicada somando 1000)
    r_multi = client.get(f"/api/v2/relatorios/executivo?projeto_ids={p1.id},{p2.id}&visao=analitica")
    assert r_multi.status_code == 200
    body = r_multi.json()
    assert body["sumario_executivo"]["materiais_realizado_liquido"] == 1000.00
    assert body["sumario_executivo"]["servicos_contratado"] == 2000.00
    assert len(body["notas_fiscais"]) == 1
    assert body["pendencias_e_ressalvas"]["itens_avulsos_sem_wbs"]["count"] == 0
    assert body["pendencias_e_ressalvas"]["itens_rateados_proporcionais"]["count"] == 2  # 1 item rateado em 2 fases
    assert body["detalhamento_analitico"] is not None
    assert len(body["detalhamento_analitico"]["itens_wbs"]) == 2


def test_relatorio_executivo_pdf_executiva_e_analitica_xml_chars(client, db_session):
    _, forn, p1, _, amb1, _, cen1, _, cl_div, _, mat_div, _, _ = _seed_two_phases(db_session)
    forn.nome = "Depósito São José & Cia <Matriz>"
    comp = Compra(id="comp-pdf", cliente_id="cli-t", projeto_id=p1.id, fornecedor_id=forn.id, numero_nf="NF-PDF & 01", data_compra=date(2026, 12, 6), valor_total=Decimal("500.00"))
    ic = ItemCompra(id="ic-pdf-1", compra_id=comp.id, projeto_id=p1.id, material_id=mat_div.id, descricao_nf="Lote <Teste> & Fixação 100%", qtd_comprada=1, preco_unitario_real=500, classe_id=cl_div.id, classe_classificacao=cl_div.nome)
    ip = ItemProjeto(id="ip-pdf-pend", ambiente_id=amb1.id, material_id=mat_div.id, cenario_id=cen1.id, qtd_necessaria_liquida=1, qtd_calculada_bruta=1, preco_unitario_estimado=250, descricao_item="Item Pendente Sem Compra", classe_id=cl_div.id, classe_nome=cl_div.nome)
    db_session.add_all([comp, ic, ip])
    db_session.commit()

    for visao in ("executiva", "analitica"):
        resp = client.get(f"/api/v2/relatorios/executivo/pdf?projeto_ids={p1.id}&visao={visao}")
        assert resp.status_code == 200
        assert resp.headers["content-type"].startswith("application/pdf")
        disp = resp.headers.get("content-disposition", "")
        assert "relatorio_executivo_obra-01_" in disp and disp.endswith('.pdf"')
        assert resp.content.startswith(b"%PDF-1.")
        assert len(resp.content) > 1500


def test_compra_manual_sem_material_id_e_remocao_servicos_sync(client, db_session):
    """Valida compra manual com fornecedor_nome/sem material_id e ausência da rota legada /servicos-sync."""
    ensure_taxonomia_canonica(db_session)
    db_session.commit()
    _, _, p1, *_ = _seed_two_phases(db_session)

    # Rota legada /servicos-sync removida
    r_leg = client.put(
        f"/api/v2/projetos/{p1.id}/servicos-sync",
        json={"servicos": [], "pagamentos": []},
    )
    assert r_leg.status_code in (404, 405)

    # Compra manual sem fornecedor_id e sem material_id prévio
    cl_div = db_session.query(ClasseMaterial).filter_by(eh_diversos=True).first()
    r_comp = client.post(
        "/api/v2/financeiro/compras",
        json={
            "projeto_id": p1.id,
            "fornecedor_nome": "Depósito Novo Teste",
            "numero_nf": "REC-001",
            "data_compra": "2026-11-20",
            "valor_total": 120.0,
            "forma_pagamento": "pix",
            "condicao_pagamento": "a_vista",
            "quantidade_parcelas": 1,
            "itens": [
                {
                    "descricao_nf": "Parafuso sextavado avulso",
                    "qtd_comprada": 2.0,
                    "preco_unitario_real": 60.0,
                    "unidade": "cx",
                    "classe_id": cl_div.id,
                    "classe_classificacao": cl_div.nome,
                }
            ],
        },
    )
    assert r_comp.status_code == 200, r_comp.text
    body = r_comp.json()
    assert body["compra_id"]
    conc = get_conciliacao_fase(db_session, p1.id)
    assert conc["resumo"]["realizado_liquido_nf"] == 120.0


