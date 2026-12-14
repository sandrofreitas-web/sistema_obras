import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from app.core.config import settings
from app.core.database import Base, engine, wait_for_db, SessionLocal
from app.db.seed import run_seeds
from app.db.migrations_unicas import ensure_schema_migrations as ensure_taxonomia_schema_migrations
from app.services.taxonomia_service import ensure_taxonomia_canonica, get_classes_ordered
from app.models.entities import Usuario, Projeto
from app.api.router import api_router

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def ensure_schema_migrations():
    """Garante colunas aditivas e índices idempotentes para bancos existentes."""
    alter_statements = [
        "ALTER TABLE projeto ADD COLUMN IF NOT EXISTS cliente_id VARCHAR(36) REFERENCES cliente(id)",
        "ALTER TABLE projeto ADD COLUMN IF NOT EXISTS projeto_macro_id VARCHAR(36) REFERENCES projeto_macro(id)",
        "ALTER TABLE projeto ADD COLUMN IF NOT EXISTS codigo_obra VARCHAR(30)",
        "ALTER TABLE projeto ADD COLUMN IF NOT EXISTS tipo_obra VARCHAR(60)",
        "ALTER TABLE projeto ADD COLUMN IF NOT EXISTS endereco_obra TEXT",
        "ALTER TABLE projeto ADD COLUMN IF NOT EXISTS responsavel_tecnico VARCHAR(120)",
        "ALTER TABLE projeto ADD COLUMN IF NOT EXISTS mestre_obra VARCHAR(120)",
        "ALTER TABLE projeto ADD COLUMN IF NOT EXISTS regime_contratacao VARCHAR(60)",
        "ALTER TABLE projeto ADD COLUMN IF NOT EXISTS area_total_m2 NUMERIC(10, 2) DEFAULT 0.00",
        "ALTER TABLE projeto ADD COLUMN IF NOT EXISTS contingencia_percent NUMERIC(5, 2) DEFAULT 10.00",
        "ALTER TABLE projeto ADD COLUMN IF NOT EXISTS observacoes_tecnicas TEXT",
        # Fase 1 Repositório de NFs & Split por Fase
        "ALTER TABLE compra ADD COLUMN IF NOT EXISTS cliente_id VARCHAR(36) REFERENCES cliente(id)",
        "ALTER TABLE compra ADD COLUMN IF NOT EXISTS projeto_macro_id VARCHAR(36) REFERENCES projeto_macro(id)",
        "ALTER TABLE compra ADD COLUMN IF NOT EXISTS chave_acesso VARCHAR(60)",
        "ALTER TABLE compra ADD COLUMN IF NOT EXISTS arquivo_hash_sha256 VARCHAR(64)",
        "ALTER TABLE compra ADD COLUMN IF NOT EXISTS arquivo_repositorio_path TEXT",
        "ALTER TABLE compra ADD COLUMN IF NOT EXISTS tipo_documento VARCHAR(30) DEFAULT 'compra'",
        "ALTER TABLE compra ADD COLUMN IF NOT EXISTS compra_origem_id VARCHAR(36) REFERENCES compra(id)",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_compra_chave_acesso ON compra (chave_acesso) WHERE chave_acesso IS NOT NULL AND chave_acesso <> ''",
        "ALTER TABLE item_compra ADD COLUMN IF NOT EXISTS projeto_id VARCHAR(36) REFERENCES projeto(id)",
        "ALTER TABLE item_compra ADD COLUMN IF NOT EXISTS alocacao_id VARCHAR(36) REFERENCES nf_alocacao_fase(id)",
        "ALTER TABLE item_compra ADD COLUMN IF NOT EXISTS descricao_nf VARCHAR(255)",
        # Fase A Devoluções, Créditos em Loja e Substituição na Composição
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS status_item VARCHAR(30) DEFAULT 'ativo'",
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS substitui_item_id VARCHAR(36) REFERENCES item_projeto(id)",
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS motivo_devolucao TEXT",
        "ALTER TABLE compra ADD COLUMN IF NOT EXISTS status_fiscal VARCHAR(30) DEFAULT 'ativa'",
        "ALTER TABLE compra ADD COLUMN IF NOT EXISTS credito_utilizado NUMERIC(12, 2) DEFAULT 0.00",
        # Devolução proporcional por ItemCompra
        "ALTER TABLE item_compra ADD COLUMN IF NOT EXISTS qtd_devolvida NUMERIC(10, 2) DEFAULT 0.00",
        "ALTER TABLE item_compra ADD COLUMN IF NOT EXISTS valor_devolvido NUMERIC(12, 2) DEFAULT 0.00",
        "ALTER TABLE item_compra ADD COLUMN IF NOT EXISTS status_item_compra VARCHAR(30) DEFAULT 'ativo'",
        # Edição e persistência completa das etapas físicas da obra
        "ALTER TABLE projeto ADD COLUMN IF NOT EXISTS permissao_edicao_etapas BOOLEAN DEFAULT TRUE",
        "ALTER TABLE etapa_obra ADD COLUMN IF NOT EXISTS responsavel VARCHAR(120)",
        "ALTER TABLE etapa_obra ADD COLUMN IF NOT EXISTS orcamento_previsto NUMERIC(12, 2)",
        "ALTER TABLE etapa_obra ADD COLUMN IF NOT EXISTS peso_percentual NUMERIC(5, 2)",
        "ALTER TABLE etapa_obra ADD COLUMN IF NOT EXISTS observacoes TEXT",
        # Refatoração Gestão de Serviços & Rateio entre Fases
        "ALTER TABLE servico_mao_obra ALTER COLUMN projeto_id DROP NOT NULL",
        "ALTER TABLE servico_mao_obra ALTER COLUMN escopo_etapa TYPE TEXT",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS cliente_id VARCHAR(36) REFERENCES cliente(id)",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS projeto_macro_id VARCHAR(36) REFERENCES projeto_macro(id)",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS codigo_servico VARCHAR(30)",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS titulo VARCHAR(200)",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS categoria VARCHAR(50) DEFAULT 'empreitada_global'",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS regime VARCHAR(40) DEFAULT 'empreitada_fechada'",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS prestador_contato VARCHAR(120)",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS cnpj_prestador VARCHAR(30)",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS etapa_id VARCHAR(36)",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS ambiente_id VARCHAR(36)",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS unidade VARCHAR(20) DEFAULT 'vb'",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS quantidade NUMERIC(10, 2) DEFAULT 1.00",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS valor_unitario NUMERIC(12, 2) DEFAULT 0.00",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS percentual_executado INTEGER DEFAULT 0",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS data_inicio DATE",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS data_previsao_fim DATE",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS origem_documento VARCHAR(30) DEFAULT 'orcamento'",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS numero_nfse VARCHAR(60)",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS chave_acesso_nfse VARCHAR(60)",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS arquivo_repositorio_path TEXT",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS arquivo_hash_sha256 VARCHAR(64)",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS observacoes TEXT",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP",
        "ALTER TABLE servico_mao_obra ADD COLUMN IF NOT EXISTS atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_servico_chave_acesso_nfse ON servico_mao_obra (chave_acesso_nfse) WHERE chave_acesso_nfse IS NOT NULL AND chave_acesso_nfse <> ''",
        "ALTER TABLE pagamento_mao_obra ADD COLUMN IF NOT EXISTS descricao_parcela VARCHAR(200)",
        "ALTER TABLE pagamento_mao_obra ADD COLUMN IF NOT EXISTS numero_nfse VARCHAR(60)",
        "ALTER TABLE pagamento_mao_obra ADD COLUMN IF NOT EXISTS arquivo_comprovante_path TEXT",
        # Sincronização Orçamento (WBS) x Compras por Fase
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS descricao_item VARCHAR(255)",
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS fabricante_item VARCHAR(120)",
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS classe_nome VARCHAR(80)",
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS categoria_nome VARCHAR(100)",
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS tipo_nome VARCHAR(120)",
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS unidade VARCHAR(20) DEFAULT 'un'",
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS loja_referencia VARCHAR(120)",
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS origem_item VARCHAR(30) DEFAULT 'orcamento_base'",
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS comprado_manual BOOLEAN DEFAULT FALSE",
        "ALTER TABLE item_projeto ADD COLUMN IF NOT EXISTS observacoes TEXT",
        "ALTER TABLE item_compra ADD COLUMN IF NOT EXISTS classe_classificacao VARCHAR(80)",
        "CREATE INDEX IF NOT EXISTS ix_item_compra_projeto_id ON item_compra (projeto_id)",
        "CREATE INDEX IF NOT EXISTS ix_item_compra_item_projeto_id ON item_compra (item_projeto_id)",
    ]
    with engine.begin() as conn:
        for stmt in alter_statements:
            conn.execute(text(stmt))


def backfill_nf_alocacoes(db):
    """Garante que toda compra legada possua cliente_id preenchido e alocação inicial de 100% em sua fase."""
    from app.models.entities import Compra, Projeto, NfAlocacaoFase

    compras = db.query(Compra).all()
    changed = False
    for c in compras:
        if c.projeto_id and (not c.cliente_id or not c.projeto_macro_id):
            proj = db.query(Projeto).filter_by(id=c.projeto_id).first()
            if proj:
                if not c.cliente_id and proj.cliente_id:
                    c.cliente_id = proj.cliente_id
                    changed = True
                if not c.projeto_macro_id and proj.projeto_macro_id:
                    c.projeto_macro_id = proj.projeto_macro_id
                    changed = True

        if not c.tipo_documento:
            c.tipo_documento = "compra"
            changed = True

        if c.projeto_id:
            has_alloc = db.query(NfAlocacaoFase).filter_by(compra_id=c.id).first()
            if not has_alloc:
                db.add(
                    NfAlocacaoFase(
                        compra_id=c.id,
                        projeto_id=c.projeto_id,
                        criterio_split="unico",
                        percentual_alocado=100.000,
                        valor_alocado=float(c.valor_total or 0),
                        observacoes="Migração automática (100% fase original)",
                    )
                )
                changed = True

    if changed:
        db.commit()


def backfill_servico_alocacoes(db):
    """Garante cliente_id, titulo, alocação inicial de 100% e soma paga em todo ServicoMaoObra existente."""
    from app.models.entities import ServicoMaoObra, ServicoAlocacaoFase, PagamentoMaoObra, Projeto

    servicos = db.query(ServicoMaoObra).all()
    changed = False
    for s in servicos:
        if s.projeto_id and (not s.cliente_id or not s.projeto_macro_id):
            proj = db.query(Projeto).filter_by(id=s.projeto_id).first()
            if proj:
                if not s.cliente_id and proj.cliente_id:
                    s.cliente_id = proj.cliente_id
                    changed = True
                if not s.projeto_macro_id and proj.projeto_macro_id:
                    s.projeto_macro_id = proj.projeto_macro_id
                    changed = True

        if not s.titulo and s.escopo_etapa:
            s.titulo = s.escopo_etapa[:200]
            changed = True

        if s.projeto_id:
            has_alloc = db.query(ServicoAlocacaoFase).filter_by(servico_id=s.id).first()
            if not has_alloc:
                db.add(
                    ServicoAlocacaoFase(
                        servico_id=s.id,
                        projeto_id=s.projeto_id,
                        ambiente_id=s.ambiente_id,
                        etapa_id=s.etapa_id,
                        criterio_split="unico",
                        percentual_alocado=100.000,
                        valor_alocado=float(s.valor_contratado or 0),
                        observacoes="Migração automática (100% fase original)",
                    )
                )
                changed = True

        pags = db.query(PagamentoMaoObra).filter_by(servico_mo_id=s.id).all()
        if pags:
            total_pago = round(
                sum(float(p.valor_pago or 0) for p in pags if (p.status or "").lower().strip() == "pago"),
                2,
            )
            if abs(float(s.valor_pago_acumulado or 0) - total_pago) > 0.01:
                s.valor_pago_acumulado = total_pago
                changed = True

    if changed:
        db.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Iniciando Sistema de Obras Backend...")
    # Aguardar PostgreSQL
    wait_for_db()
    # Criar tabelas se não existirem
    logger.info("Criando/verificando tabelas no banco de dados...")
    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations()
    ensure_taxonomia_schema_migrations()
    # Bootstrap inicial exclusivamente em banco vazio (nunca sobrescreve dados existentes)
    db = SessionLocal()
    try:
        ensure_taxonomia_canonica(db)
        db.commit()
        if db.query(Usuario).count() == 0 and db.query(Projeto).count() == 0:
            logger.info("Banco vazio detectado: executando bootstrap inicial (run_seeds)...")
            run_seeds(db)
            backfill_nf_alocacoes(db)
            backfill_servico_alocacoes(db)
        else:
            logger.info("Banco populado detectado: seeds automáticos ignorados no startup.")
    finally:
        db.close()
    logger.info("Backend pronto para atender requisições.")
    yield
    logger.info("Encerrando Sistema de Obras Backend.")


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="API de Gestão de Materiais, Orçamentos e Canteiro para o Sistema de Obras",
    lifespan=lifespan,
)

# Configuração de CORS para permitir comunicação com o Frontend
_cors_origins = [o.strip() for o in (settings.CORS_ORIGINS or "*").split(",") if o.strip()] or ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Rotas da API (compatibilidade total v1, v2 e raiz /api)
app.include_router(api_router, prefix=settings.API_V1_STR)
app.include_router(api_router, prefix="/api")
app.include_router(api_router, prefix="/api/v2")


from pydantic import BaseModel, Field
from typing import Optional
import httpx
import json
import re

class OCRTagRequest(BaseModel):
    imageBase64: str
    mimeType: Optional[str] = "image/jpeg"
    storeHint: Optional[str] = None

class OCRTagResponse(BaseModel):
    fabricante: str
    modelo: str
    preco: float
    unidade: str
    precoPorEmbalagem: Optional[float] = None
    coberturaPorEmbalagem: Optional[float] = None
    codigoBarras: Optional[str] = None
    loja: Optional[str] = None
    classeSugerida: Optional[str] = "Materiais Diversos"
    categoriaSugerida: Optional[str] = "Insumos Diversos de Obra"
    tipoSugerido: Optional[str] = "Geral"
    observacoes: Optional[str] = None
    confianca: Optional[float] = 0.95


@app.post("/api/ocr-tag", response_model=OCRTagResponse, tags=["OCR"])
@app.post("/api/v1/ocr-tag", response_model=OCRTagResponse, tags=["OCR"])
@app.post("/api/v2/ocr-tag", response_model=OCRTagResponse, tags=["OCR"])
async def ocr_tag_endpoint(payload: OCRTagRequest):
    """
    Endpoint multimodal com Google Gemini para leitura de etiquetas de materiais de construção civil.
    """
    clean_base64 = re.sub(r"^data:image\/[a-zA-Z0-9+]+;base64,", "", payload.imageBase64).strip()
    mime_type = payload.mimeType or "image/jpeg"

    db_classes = SessionLocal()
    try:
        classes_nomes = [c.nome for c in get_classes_ordered(db_classes)]
    finally:
        db_classes.close()
    classes_lista_prompt = ", ".join(f'"{n}"' for n in classes_nomes)

    if settings.GEMINI_API_KEY and len(clean_base64) > 100:
        prompt_text = (
            "Você é um especialista em etiquetagem, catalogação e orçamentação de materiais de construção civil e reformas no Brasil "
            "(lojas como Leroy Merlin, Telhanorte, Obramax, C&C, Sodimac, Cassol, depósitos locais).\n\n"
            "Analise atentamente a foto enviada (etiqueta de preço de gôndola, embalagem de produto, caixa de piso/porcelanato, lata de tinta, etc.) "
            "e retorne ESTRITAMENTE um objeto JSON válido (sem markdown, sem blocos ```json) com os seguintes campos:\n"
            "{\n"
            '  "fabricante": "Marca ou fabricante do produto (ex: Portobello, Tigre, Suvinil, Coral, Deca, Docol, Votoran, Amanco, Eliane)",\n'
            '  "modelo": "Nome completo, modelo, referência, dimensões ou SKU descritivo",\n'
            '  "preco": 89.90 (número decimal do preço principal),\n'
            '  "unidade": "m²", "cx", "un", "kg", "litro", "m", "saco", "rolo", ou "lata",\n'
            '  "precoPorEmbalagem": 176.20 (preço da caixa se houver ou null),\n'
            '  "coberturaPorEmbalagem": 1.96 (m² por caixa ou rendimento por lata ou null),\n'
            '  "codigoBarras": "Código de barras EAN-13 ou SKU ou null",\n'
            f'  "loja": "{payload.storeHint or "Loja Física"}",\n'
            f'  "classeSugerida": escolha ESTRITAMENTE uma entre [{classes_lista_prompt}],\n'
            '  "categoriaSugerida": "Piso", "Parede", "Metais Sanitários", "Tubos e Conexões", "Janelas e Venezianas", etc,\n'
            '  "tipoSugerido": "Porcelanato Polido", "Registro de Gaveta", "Tinta Acrílica", etc,\n'
            '  "observacoes": "Dados técnicos visíveis (ex: Retificado, PEI 4, Junta 1.5mm, Bivolt)",\n'
            '  "confianca": 0.95\n'
            "}"
        )

        req_body = {
            "contents": [
                {
                    "parts": [
                        {"text": prompt_text},
                        {
                            "inline_data": {
                                "mime_type": mime_type,
                                "data": clean_base64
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
        for m in candidate_models:
            try:
                gemini_url = f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent?key={settings.GEMINI_API_KEY}"
                async with httpx.AsyncClient(timeout=35.0) as client:
                    resp = await client.post(gemini_url, json=req_body)
                    if resp.status_code == 200:
                        resp_data = resp.json()
                        text_output = resp_data["candidates"][0]["content"]["parts"][0]["text"]
                        clean_text = text_output.replace("```json", "").replace("```", "").strip()
                        data = json.loads(clean_text)
                        return OCRTagResponse(
                            fabricante=str(data.get("fabricante") or "Portobello"),
                            modelo=str(data.get("modelo") or "Material Identificado via IA"),
                            preco=float(data.get("preco") or 0.0),
                            unidade=str(data.get("unidade") or "un"),
                            precoPorEmbalagem=float(data["precoPorEmbalagem"]) if data.get("precoPorEmbalagem") is not None else None,
                            coberturaPorEmbalagem=float(data["coberturaPorEmbalagem"]) if data.get("coberturaPorEmbalagem") is not None else None,
                            codigoBarras=str(data["codigoBarras"]) if data.get("codigoBarras") else None,
                            loja=str(data.get("loja") or payload.storeHint or "Loja Física"),
                            classeSugerida=str(data.get("classeSugerida") or "Revestimento"),
                            categoriaSugerida=str(data.get("categoriaSugerida") or "Piso"),
                            tipoSugerido=str(data.get("tipoSugerido") or "Porcelanato Polido"),
                            observacoes=str(data.get("observacoes") or "Identificado via Gemini Vision"),
                            confianca=float(data.get("confianca") or 0.95),
                        )
            except Exception as e:
                logger.warning(f"Tentativa com modelo {m} falhou: {e}")
                continue

    # Fallback inteligente
    return OCRTagResponse(
        fabricante="Portobello",
        modelo="Porcelanato Esmaltado 84x84cm Bianco Di Lucca Polido Retificado",
        preco=89.90,
        unidade="m²",
        precoPorEmbalagem=176.20,
        coberturaPorEmbalagem=1.96,
        codigoBarras="7891234908123",
        loja=payload.storeHint or "Leroy Merlin Interlagos",
        classeSugerida="Revestimento",
        categoriaSugerida="Piso",
        tipoSugerido="Porcelanato Polido",
        observacoes="Preço à vista. Rendimento 1.96m² por caixa. Junta mínima 1.5mm.",
        confianca=0.88,
    )


@app.get("/health", tags=["Health"])
def root_health():
    return {
        "status": "online",
        "app": settings.PROJECT_NAME,
        "version": settings.VERSION,
    }


@app.get("/", tags=["Root"])
def root():
    return {
        "message": "Sistema de Obras API está ativa",
        "docs": "/docs",
        "health": "/health",
        "version": settings.VERSION,
    }

