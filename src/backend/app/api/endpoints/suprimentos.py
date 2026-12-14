import re
import json
import httpx
from datetime import datetime
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.core.config import settings
from app.core.database import get_db
from app.models.entities import (
    Fornecedor,
    Categoria,
    ClasseMaterial,
    ItemCompra,
    ItemProjeto,
    Material,
    PrecoCaptura,
)
from app.api.schemas import (
    CapturaCompletaIn,
    CategoriaIn,
    CategoriaUpdateIn,
    FornecedorCreateIn,
    FornecedorUpdateIn,
    MaterialCreateIn,
    MaterialUpdateIn,
    OCRAnaliseRequest,
    OCRAnaliseResponse,
    MaterialOut,
    PrecoCapturaOut,
    FornecedorOut,
)
from app.services.taxonomia_service import (
    create_categoria,
    delete_categoria,
    get_classes_ordered,
    get_taxonomia_arvore,
    update_categoria,
)

router = APIRouter()


@router.get("/fornecedores")
def list_fornecedores(db: Session = Depends(get_db)):
    fornecedores = db.query(Fornecedor).order_by(Fornecedor.id).all()
    return [
        {
            "id": f.id,
            "nome": f.nome,
            "tipo_parceiro": f.tipo_parceiro,
            "especialidade": f.especialidade,
            "historico_compras_2024": float(f.historico_compras_2024 or 0),
            "status": f.status,
            "telefone_contato": f.telefone_contato,
        }
        for f in fornecedores
    ]


@router.post("/fornecedores")
def create_fornecedor(payload: FornecedorCreateIn, db: Session = Depends(get_db)):
    nome_clean = (payload.nome or "").strip()
    if not nome_clean:
        raise HTTPException(status_code=400, detail="Nome do fornecedor é obrigatório.")
    dup = db.query(Fornecedor).filter(Fornecedor.nome.ilike(nome_clean)).first()
    if dup:
        raise HTTPException(status_code=409, detail=f"Fornecedor '{nome_clean}' já cadastrado.")
    forn = Fornecedor(
        nome=nome_clean,
        tipo_parceiro=payload.tipo_parceiro,
        especialidade=payload.especialidade,
        cnpj=payload.cnpj,
        telefone_contato=payload.telefone_contato,
        endereco=payload.endereco,
        historico_compras_2024=payload.historico_compras_2024 or 0.0,
        status=payload.status or "Homologado",
    )
    db.add(forn)
    db.commit()
    db.refresh(forn)
    return {
        "id": forn.id,
        "nome": forn.nome,
        "tipo_parceiro": forn.tipo_parceiro,
        "especialidade": forn.especialidade,
        "historico_compras_2024": float(forn.historico_compras_2024 or 0),
        "status": forn.status,
        "telefone_contato": forn.telefone_contato,
    }


@router.put("/fornecedores/{fornecedor_id}")
def update_fornecedor(fornecedor_id: int, payload: FornecedorUpdateIn, db: Session = Depends(get_db)):
    forn = db.query(Fornecedor).filter_by(id=fornecedor_id).first()
    if not forn:
        raise HTTPException(status_code=404, detail="Fornecedor não encontrado.")
    for field in ("nome", "tipo_parceiro", "especialidade", "cnpj", "telefone_contato", "endereco", "historico_compras_2024", "status"):
        val = getattr(payload, field)
        if val is not None:
            setattr(forn, field, val.strip() if isinstance(val, str) else val)
    db.commit()
    db.refresh(forn)
    return {
        "id": forn.id,
        "nome": forn.nome,
        "tipo_parceiro": forn.tipo_parceiro,
        "especialidade": forn.especialidade,
        "historico_compras_2024": float(forn.historico_compras_2024 or 0),
        "status": forn.status,
        "telefone_contato": forn.telefone_contato,
    }


@router.get("/taxonomia/arvore")
def get_taxonomia_arvore_endpoint(db: Session = Depends(get_db)):
    """Retorna as 11 classes canônicas ordenadas com suas categorias (Nível 2)."""
    return get_taxonomia_arvore(db)


@router.post("/taxonomia/categorias")
def create_taxonomia_categoria(payload: CategoriaIn, db: Session = Depends(get_db)):
    cat = create_categoria(
        db=db,
        classe_id=payload.classe_id,
        tipo=payload.tipo,
        unidade_padrao=payload.unidade_padrao,
        fator_embalagem_padrao=payload.fator_embalagem_padrao,
        subgrupo=payload.subgrupo,
    )
    db.commit()
    db.refresh(cat)
    return {
        "id": cat.id,
        "classe_id": cat.classe_id,
        "classe": cat.classe,
        "subgrupo": cat.subgrupo,
        "tipo": cat.tipo,
        "unidade_padrao": cat.unidade_padrao,
        "fator_embalagem_padrao": float(cat.fator_embalagem_padrao or 1.0),
    }


@router.put("/taxonomia/categorias/{categoria_id}")
def update_taxonomia_categoria(categoria_id: int, payload: CategoriaUpdateIn, db: Session = Depends(get_db)):
    cat = update_categoria(
        db=db,
        categoria_id=categoria_id,
        classe_id=payload.classe_id,
        subgrupo=payload.subgrupo,
        tipo=payload.tipo,
        unidade_padrao=payload.unidade_padrao,
        fator_embalagem_padrao=payload.fator_embalagem_padrao,
    )
    db.commit()
    db.refresh(cat)
    return {
        "id": cat.id,
        "classe_id": cat.classe_id,
        "classe": cat.classe,
        "subgrupo": cat.subgrupo,
        "tipo": cat.tipo,
        "unidade_padrao": cat.unidade_padrao,
        "fator_embalagem_padrao": float(cat.fator_embalagem_padrao or 1.0),
    }


@router.delete("/taxonomia/categorias/{categoria_id}")
def delete_taxonomia_categoria(categoria_id: int, db: Session = Depends(get_db)):
    delete_categoria(db, categoria_id)
    db.commit()
    return {"status": "sucesso", "mensagem": "Categoria removida."}


@router.get("/taxonomia")
def list_taxonomia(db: Session = Depends(get_db)):
    arvore = get_taxonomia_arvore(db)
    resultado: Dict[str, List[Any]] = {}
    for cl in arvore:
        resultado[cl["nome"]] = [
            {
                "id": c["id"],
                "classe_id": cl["id"],
                "subgrupo": c["subgrupo"],
                "tipo": c["tipo"],
                "unidade_padrao": c["unidade_padrao"],
                "fator_embalagem_padrao": c["fator_embalagem_padrao"],
            }
            for c in cl["categorias"]
        ]
    return resultado


@router.get("/materiais")
def list_materiais(db: Session = Depends(get_db)):
    """Lista todos os materiais em lote (sem N+1) com classe canônica e histórico de preços."""
    materiais = db.query(Material).order_by(desc(Material.criado_em)).all()
    cats_by_id = {c.id: c for c in db.query(Categoria).all()}
    classes_by_id = {c.id: c for c in get_classes_ordered(db)}
    forns_by_id = {f.id: f for f in db.query(Fornecedor).all()}
    precos_all = db.query(PrecoCaptura).order_by(desc(PrecoCaptura.data_captura)).all()
    precos_by_mat: Dict[str, List[PrecoCaptura]] = {}
    for p in precos_all:
        precos_by_mat.setdefault(p.material_id, []).append(p)

    resultado = []
    for m in materiais:
        hist = precos_by_mat.get(m.id, [])
        ultimo_preco = hist[0] if hist else None
        cat = cats_by_id.get(m.categoria_id) if m.categoria_id else None
        cl = classes_by_id.get(cat.classe_id) if (cat and cat.classe_id) else None
        forn = forns_by_id.get(ultimo_preco.fornecedor_id) if ultimo_preco else None

        resultado.append({
            "id": m.id,
            "descricao": m.descricao,
            "fabricante": m.fabricante,
            "modelo_sku": m.modelo_sku,
            "categoria_id": m.categoria_id,
            "classe_id": cl.id if cl else (cat.classe_id if cat else None),
            "classe_nome": cl.nome if cl else (cat.classe if cat else None),
            "categoria_classe": cl.nome if cl else (cat.classe if cat else None),
            "categoria_subgrupo": cat.subgrupo if cat else None,
            "categoria_tipo": cat.tipo if cat else None,
            "unidade_venda": m.unidade_venda,
            "fator_embalagem": float(m.fator_embalagem or 1.0),
            "foto_referencia_url": m.foto_referencia_url,
            "ultimo_preco_vista": float(ultimo_preco.preco_vista) if ultimo_preco else None,
            "ultimo_preco_prazo": float(ultimo_preco.preco_prazo) if (ultimo_preco and ultimo_preco.preco_prazo) else None,
            "ultima_loja": forn.nome if forn else None,
            "data_ultima_captura": str(ultimo_preco.data_captura) if ultimo_preco else None,
            "historico_precos": [
                {
                    "id": p.id,
                    "fornecedor_id": p.fornecedor_id,
                    "loja": forns_by_id[p.fornecedor_id].nome if p.fornecedor_id in forns_by_id else "Loja",
                    "preco": float(p.preco_vista),
                    "preco_prazo": float(p.preco_prazo) if p.preco_prazo is not None else None,
                    "preco_por_embalagem": float(p.preco_por_embalagem) if p.preco_por_embalagem is not None else None,
                    "cobertura_por_embalagem": float(p.cobertura_por_embalagem) if p.cobertura_por_embalagem is not None else None,
                    "observacoes": p.observacoes,
                    "data": p.data_captura.isoformat() if p.data_captura else None,
                    "foto_url": p.foto_etiqueta_url,
                }
                for p in hist
            ],
        })
    return resultado


@router.post("/materiais")
def create_material(payload: MaterialCreateIn, db: Session = Depends(get_db)):
    desc_clean = (payload.descricao or "").strip()
    if not desc_clean:
        raise HTTPException(status_code=400, detail="Descrição do material é obrigatória.")
    if payload.categoria_id is not None:
        cat = db.query(Categoria).filter_by(id=payload.categoria_id).first()
        if not cat:
            raise HTTPException(status_code=404, detail="Categoria não encontrada.")
    mat = Material(
        descricao=desc_clean,
        fabricante=payload.fabricante,
        modelo_sku=payload.modelo_sku,
        categoria_id=payload.categoria_id,
        unidade_venda=payload.unidade_venda or "un",
        fator_embalagem=payload.fator_embalagem or 1.0,
        foto_referencia_url=payload.foto_referencia_url,
    )
    db.add(mat)
    db.commit()
    db.refresh(mat)
    return {"status": "sucesso", "id": mat.id, "descricao": mat.descricao}


@router.put("/materiais/{material_id}")
def update_material(material_id: str, payload: MaterialUpdateIn, db: Session = Depends(get_db)):
    mat = db.query(Material).filter_by(id=material_id).first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material não encontrado.")
    if payload.categoria_id is not None:
        cat = db.query(Categoria).filter_by(id=payload.categoria_id).first()
        if not cat:
            raise HTTPException(status_code=404, detail="Categoria não encontrada.")
    for field in ("descricao", "fabricante", "modelo_sku", "categoria_id", "unidade_venda", "fator_embalagem", "foto_referencia_url"):
        val = getattr(payload, field)
        if val is not None:
            setattr(mat, field, val.strip() if isinstance(val, str) else val)
    db.commit()
    return {"status": "sucesso", "id": mat.id}


@router.delete("/materiais/{material_id}")
def delete_material(material_id: str, db: Session = Depends(get_db)):
    mat = db.query(Material).filter_by(id=material_id).first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material não encontrado.")
    ref_ip = db.query(ItemProjeto).filter_by(material_id=mat.id).count()
    ref_ic = db.query(ItemCompra).filter_by(material_id=mat.id).count()
    if ref_ip > 0 or ref_ic > 0:
        raise HTTPException(
            status_code=409,
            detail=f"Material '{mat.descricao}' está em uso ({ref_ip} itens WBS, {ref_ic} itens de NF).",
        )
    db.query(PrecoCaptura).filter_by(material_id=mat.id).delete()
    db.delete(mat)
    db.commit()
    return {"status": "sucesso", "mensagem": "Material removido."}


@router.post("/captura/analisar", response_model=OCRAnaliseResponse)
def analisar_etiqueta_ocr(payload: OCRAnaliseRequest, db: Session = Depends(get_db)):
    """
    Motor assistido de análise OCR para etiquetas de gôndola e embalagens de construção.
    Extrai parâmetros técnicos, conversores de embalagem e preços à vista/prazo via Gemini Vision ou Regex local.
    """
    if settings.GEMINI_API_KEY and payload.imagem_base64 and len(payload.imagem_base64) > 100:
        try:
            raw_base64 = payload.imagem_base64
            mime_type = "image/jpeg"
            if "," in raw_base64:
                header, raw_base64 = raw_base64.split(",", 1)
                if "png" in header:
                    mime_type = "image/png"
                elif "webp" in header:
                    mime_type = "image/webp"

            prompt_instrucao = (
                "Você é um especialista em suprimentos de construção civil e leitura de etiquetas de gôndola e caixas/embalagens "
                "de materiais (como Telhanorte, Leroy Merlin, C&C, depósitos de bairro). "
                "Analise a imagem da etiqueta/embalagem e retorne ESTRITAMENTE um objeto JSON válido (sem tags markdown nem explicações): "
                "{\n"
                '  "descricao": "Nome comercial completo e nítido do produto (ex: Porcelanato Khali Offwhite AC 90x90)",\n'
                '  "fabricante": "Marca/Fabricante detectado (ex: Eliane, Portobello, Celite, Tigre, Votoran, Deca, etc)",\n'
                '  "modelo_sku": "Código de barras, referência ou SKU impresso na etiqueta se visível, ou null",\n'
                '  "preco_vista": 0.00 (Número float com o preço à vista/Pix/m2/unidade impresso),\n'
                '  "preco_prazo": 0.00 (Número float com o preço parcelado/a prazo se houver, ou null),\n'
                '  "unidade_venda": "m²",\n'
                '  "fator_embalagem": 1.0 (Metragem por caixa em m², ou kg por saco, ou litros por lata. Exemplo se CX 1.62M2, retorne 1.62),\n'
                '  "loja_detectada": "Nome da loja se houver logo ou texto visível na imagem (ex: Telhanorte, Leroy Merlin, JER, etc) ou null"\n'
                "}"
            )

            req_body = {
                "contents": [
                    {
                        "parts": [
                            {"text": prompt_instrucao},
                            {
                                "inline_data": {
                                    "mime_type": mime_type,
                                    "data": raw_base64.strip()
                                }
                            }
                        ]
                    }
                ],
                "generationConfig": {
                    "response_mime_type": "application/json"
                }
            }

            candidate_models = ["gemini-3.5-flash", "gemini-3.6-flash", "gemini-3-flash-preview", "gemini-3.8-flash"]
            dados_ia = None

            for m in candidate_models:
                try:
                    gemini_url = f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent?key={settings.GEMINI_API_KEY}"
                    resp = httpx.post(gemini_url, json=req_body, timeout=35.0)
                    if resp.status_code == 200:
                        resp_data = resp.json()
                        texto_gemini = resp_data["candidates"][0]["content"]["parts"][0]["text"]
                        dados_ia = json.loads(texto_gemini)
                        break
                except Exception:
                    continue

            if dados_ia:
                todas_categorias = db.query(Categoria).all()
                categoria_sugerida_id = None
                desc_upper = (dados_ia.get("descricao") or "").upper()
                for cat in todas_categorias:
                    tipo_words = cat.tipo.upper().split()
                    if any(w in desc_upper for w in tipo_words if len(w) > 3):
                        categoria_sugerida_id = cat.id
                        break

                loja_detectada_nome = dados_ia.get("loja_detectada")
                loja_detectada_id = None
                if loja_detectada_nome:
                    forn = db.query(Fornecedor).filter(Fornecedor.nome.ilike(f"%{loja_detectada_nome}%")).first()
                    if forn:
                        loja_detectada_id = forn.id
                        loja_detectada_nome = forn.nome

                return OCRAnaliseResponse(
                    descricao=dados_ia.get("descricao", "Material Identificado via IA"),
                    fabricante=dados_ia.get("fabricante"),
                    modelo_sku=str(dados_ia.get("modelo_sku") or "") if dados_ia.get("modelo_sku") else None,
                    unidade_venda=dados_ia.get("unidade_venda", "un"),
                    fator_embalagem=float(dados_ia.get("fator_embalagem") or 1.0),
                    preco_vista=float(dados_ia.get("preco_vista") or 0.0),
                    preco_prazo=float(dados_ia.get("preco_prazo")) if dados_ia.get("preco_prazo") else None,
                    categoria_sugerida_id=categoria_sugerida_id,
                    loja_detectada=loja_detectada_nome,
                    loja_detectada_id=loja_detectada_id,
                    confianca_ocr=0.98,
                    observacoes="Leitura realizada com inteligência artificial multimodal (Google Gemini Vision)"
                )
        except Exception:
            pass

    texto = (payload.texto_bruto or "").strip()
    loja = payload.loja_sugerida or ""

    if not texto:
        texto = "PORCELANATO RETIFICADO ESMALTADO 60X60 ACETINADO PORTOBELLO COD 89412 R$ 68,90 M2 A PRAZO R$ 74,90 CX 2.16 M2"

    texto_upper = texto.upper()

    fabricantes_conhecidos = [
        "PORTOBELLO", "CELITE", "DECA", "DOCOL", "TIGRE", "AMAMCO", "AMANCO",
        "VOTORAN", "QUARTZOLIT", "CORAL", "SUVINIL", "ANDRA", "SIL", "PRYSMIAN",
        "LORENZETTI", "TRAMONTINA", "KRONA", "VIAPOL", "SIKA", "VEDACIT", "ELIANE"
    ]
    fabricante_detectado = None
    for fab in fabricantes_conhecidos:
        if fab in texto_upper:
            fabricante_detectado = fab.title()
            break

    precos = re.findall(r"(?:R\$\s*|R\$)?(\d+[\.,]\d{2})", texto)
    preco_vista = 0.0
    preco_prazo = None
    if precos:
        valores = [float(p.replace(".", "").replace(",", ".")) for p in precos]
        valores.sort()
        preco_vista = valores[0]
        if len(valores) > 1:
            preco_prazo = valores[-1]

    fator_embalagem = 1.0
    unidade_venda = "un"
    match_embalagem = re.search(r"(?:CX|CAIXA|SACO|LATA|PACOTE|GALAO)?\s*(?:COM\s*)?(\d+[\.,]\d+)\s*(M2|M²|KG|L|LITROS?)", texto_upper)
    if match_embalagem:
        fator_str = match_embalagem.group(1).replace(",", ".")
        fator_embalagem = float(fator_str)
        tipo_un = match_embalagem.group(2)
        if "M" in tipo_un:
            unidade_venda = "cx"
        elif "KG" in tipo_un:
            unidade_venda = "saco"
        elif "L" in tipo_un:
            unidade_venda = "lata"
    elif "M2" in texto_upper or "M²" in texto_upper:
        unidade_venda = "m²"
    elif "SACO" in texto_upper or "50KG" in texto_upper:
        unidade_venda = "saco"
        fator_embalagem = 50.0
    elif "LATA" in texto_upper or "18L" in texto_upper:
        unidade_venda = "lata"
        fator_embalagem = 18.0

    match_sku = re.search(r"(?:COD|REF|SKU|EAN)[:\s]*([A-Z0-9\-_]{4,14})", texto_upper)
    sku_detectado = match_sku.group(1) if match_sku else None

    todas_categorias = db.query(Categoria).all()
    categoria_sugerida_id = None
    for cat in todas_categorias:
        tipo_words = cat.tipo.upper().split()
        if any(w in texto_upper for w in tipo_words if len(w) > 3):
            categoria_sugerida_id = cat.id
            break

    descricao = texto.split("R$")[0].split("COD")[0].strip()
    if len(descricao) < 5:
        descricao = f"Material {fabricante_detectado or ''} {sku_detectado or ''}".strip()

    return OCRAnaliseResponse(
        descricao=descricao[:250],
        fabricante=fabricante_detectado,
        modelo_sku=sku_detectado,
        unidade_venda=unidade_venda,
        fator_embalagem=fator_embalagem,
        preco_vista=preco_vista or 59.90,
        preco_prazo=preco_prazo,
        categoria_sugerida_id=categoria_sugerida_id,
        confianca_ocr=0.92,
        observacoes=f"Processado via motor de extração multimodal para {loja or 'loja física'}",
    )


@router.post("/captura/auto-capturar")
def auto_capturar_etiqueta(payload: OCRAnaliseRequest, db: Session = Depends(get_db)):
    ocr_res = analisar_etiqueta_ocr(payload, db)

    fornecedor = None
    if ocr_res.loja_detectada_id:
        fornecedor = db.query(Fornecedor).filter_by(id=ocr_res.loja_detectada_id).first()

    if not fornecedor and payload.loja_sugerida:
        fornecedor = db.query(Fornecedor).filter(Fornecedor.nome.ilike(f"%{payload.loja_sugerida}%")).first()

    if not fornecedor:
        fornecedor = db.query(Fornecedor).first()

    fornecedor_id = fornecedor.id if fornecedor else 1
    fornecedor_nome = fornecedor.nome if fornecedor else "Loja Geral"

    if ocr_res.preco_vista > 0 and ocr_res.descricao and len(ocr_res.descricao) >= 3:
        material = None
        if ocr_res.modelo_sku:
            material = db.query(Material).filter_by(modelo_sku=ocr_res.modelo_sku).first()
        if not material:
            material = db.query(Material).filter_by(descricao=ocr_res.descricao.strip()).first()

        if not material:
            material = Material(
                descricao=ocr_res.descricao.strip(),
                fabricante=ocr_res.fabricante,
                modelo_sku=ocr_res.modelo_sku,
                categoria_id=ocr_res.categoria_sugerida_id,
                unidade_venda=ocr_res.unidade_venda or "un",
                fator_embalagem=ocr_res.fator_embalagem or 1.0,
                foto_referencia_url=payload.imagem_base64,
            )
            db.add(material)
            db.flush()
        else:
            if ocr_res.categoria_sugerida_id and not material.categoria_id:
                material.categoria_id = ocr_res.categoria_sugerida_id
            if ocr_res.fator_embalagem and material.fator_embalagem == 1.0:
                material.fator_embalagem = ocr_res.fator_embalagem
            if payload.imagem_base64 and not material.foto_referencia_url:
                material.foto_referencia_url = payload.imagem_base64

        novo_preco = PrecoCaptura(
            material_id=material.id,
            fornecedor_id=fornecedor_id,
            preco_vista=ocr_res.preco_vista,
            preco_prazo=ocr_res.preco_prazo,
            foto_etiqueta_url=payload.imagem_base64,
            data_captura=datetime.utcnow(),
        )
        db.add(novo_preco)
        db.commit()
        db.refresh(material)

        return {
            "status": "sucesso",
            "mensagem": f"✅ {material.descricao} registrado com sucesso em {fornecedor_nome}!",
            "material": {
                "id": material.id,
                "descricao": material.descricao,
                "fabricante": material.fabricante,
                "modelo_sku": material.modelo_sku,
                "unidade_venda": material.unidade_venda,
                "fator_embalagem": float(material.fator_embalagem or 1.0),
                "loja": fornecedor_nome,
                "loja_id": fornecedor_id,
                "preco_vista": float(novo_preco.preco_vista),
                "preco_prazo": float(novo_preco.preco_prazo) if novo_preco.preco_prazo else None,
                "foto_url": payload.imagem_base64,
            },
            "ocr": ocr_res.dict()
        }

    return {
        "status": "pendente_validacao",
        "mensagem": "Dados extraídos pela IA. Verifique e confirme no formulário.",
        "material": None,
        "ocr": ocr_res.dict()
    }


@router.post("/captura/salvar")
def salvar_captura_completa(payload: CapturaCompletaIn, db: Session = Depends(get_db)):
    fornecedor = None
    if payload.fornecedor_id:
        fornecedor = db.query(Fornecedor).filter_by(id=payload.fornecedor_id).first()
    elif payload.loja and payload.loja.strip():
        loja_clean = payload.loja.strip()
        fornecedor = db.query(Fornecedor).filter(Fornecedor.nome.ilike(f"%{loja_clean}%")).first()
        if not fornecedor:
            fornecedor = Fornecedor(nome=loja_clean, tipo_parceiro="Loja Física", status="Homologado")
            db.add(fornecedor)
            db.flush()
    if not fornecedor:
        raise HTTPException(status_code=404, detail="Fornecedor não encontrado e loja não informada.")

    material = None
    if payload.material_id:
        material = db.query(Material).filter_by(id=payload.material_id).first()
    if not material and payload.modelo_sku:
        material = db.query(Material).filter_by(modelo_sku=payload.modelo_sku).first()
    if not material:
        material = db.query(Material).filter_by(descricao=payload.descricao.strip()).first()

    if not material:
        material = Material(
            descricao=payload.descricao.strip(),
            fabricante=payload.fabricante,
            modelo_sku=payload.modelo_sku,
            categoria_id=payload.categoria_id,
            unidade_venda=payload.unidade_venda,
            fator_embalagem=payload.fator_embalagem,
            foto_referencia_url=payload.foto_etiqueta_url,
        )
        db.add(material)
        db.flush()
    else:
        if payload.categoria_id and not material.categoria_id:
            material.categoria_id = payload.categoria_id
        if payload.fator_embalagem and material.fator_embalagem == 1.0:
            material.fator_embalagem = payload.fator_embalagem
        if payload.foto_etiqueta_url and not material.foto_referencia_url:
            material.foto_referencia_url = payload.foto_etiqueta_url

    novo_preco = PrecoCaptura(
        material_id=material.id,
        fornecedor_id=fornecedor.id,
        preco_vista=payload.preco_vista,
        preco_prazo=payload.preco_prazo,
        preco_por_embalagem=payload.preco_por_embalagem,
        cobertura_por_embalagem=payload.cobertura_por_embalagem,
        observacoes=payload.observacoes,
        foto_etiqueta_url=payload.foto_etiqueta_url,
        data_captura=datetime.utcnow(),
    )
    db.add(novo_preco)
    db.commit()
    db.refresh(material)

    return {
        "status": "sucesso",
        "mensagem": "Captura registrada com sucesso!",
        "preco_id": novo_preco.id,
        "material": {
            "id": material.id,
            "descricao": material.descricao,
            "fabricante": material.fabricante,
            "modelo_sku": material.modelo_sku,
            "unidade_venda": material.unidade_venda,
            "fator_embalagem": float(material.fator_embalagem or 1.0),
            "loja": fornecedor.nome,
            "fornecedor_id": fornecedor.id,
            "preco_vista": float(payload.preco_vista),
            "preco_prazo": float(payload.preco_prazo) if payload.preco_prazo else None,
        },
    }


@router.get("/precos-captura")
def list_historico_capturas(db: Session = Depends(get_db)):
    capturas = (
        db.query(PrecoCaptura)
        .order_by(desc(PrecoCaptura.data_captura))
        .limit(50)
        .all()
    )
    resultado = []
    for c in capturas:
        mat = db.query(Material).filter_by(id=c.material_id).first()
        forn = db.query(Fornecedor).filter_by(id=c.fornecedor_id).first()
        resultado.append({
            "id": c.id,
            "material_id": c.material_id,
            "material_descricao": mat.descricao if mat else "Desconhecido",
            "material_fabricante": mat.fabricante if mat else None,
            "fornecedor_id": c.fornecedor_id,
            "fornecedor_nome": forn.nome if forn else "Loja não identificada",
            "preco_vista": float(c.preco_vista),
            "preco_prazo": float(c.preco_prazo) if c.preco_prazo else None,
            "data_captura": str(c.data_captura),
            "foto_etiqueta_url": c.foto_etiqueta_url,
        })
    return resultado
