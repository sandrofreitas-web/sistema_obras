import uuid
from datetime import datetime, date
from typing import Optional, List
from sqlalchemy import (
    Column,
    String,
    Integer,
    Numeric,
    Text,
    Date,
    DateTime,
    Boolean,
    ForeignKey,
    JSON,
)
from sqlalchemy.orm import relationship
from app.core.database import Base


def generate_uuid():
    return str(uuid.uuid4())


class Usuario(Base):
    __tablename__ = "usuario"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    nome = Column(String(150), nullable=False)
    email = Column(String(120), nullable=True)
    telefone = Column(String(30), nullable=True)
    cargo = Column(String(100), nullable=True)
    papel = Column(String(50), default="gestor")  # 'gestor', 'arquiteto', 'mestre_obras', 'cliente'
    permissao = Column(String(50), default="operador")
    criado_em = Column(DateTime, default=datetime.utcnow)

    precos_capturados = relationship("PrecoCaptura", back_populates="usuario")


class Fornecedor(Base):
    __tablename__ = "fornecedor"

    id = Column(Integer, primary_key=True, autoincrement=True)
    nome = Column(String(150), nullable=False, unique=True)
    tipo_parceiro = Column(String(80), nullable=True)
    especialidade = Column(Text, nullable=True)
    cnpj = Column(String(20), nullable=True)
    telefone_contato = Column(String(30), nullable=True)
    endereco = Column(Text, nullable=True)
    historico_compras_2024 = Column(Numeric(12, 2), default=0.00)
    status = Column(String(30), default="Homologado")
    latitude = Column(Numeric(10, 8), nullable=True)
    longitude = Column(Numeric(11, 8), nullable=True)
    criado_em = Column(DateTime, default=datetime.utcnow)

    precos = relationship("PrecoCaptura", back_populates="fornecedor")
    compras = relationship("Compra", back_populates="fornecedor")


class ClasseMaterial(Base):
    __tablename__ = "classe_material"

    id = Column(Integer, primary_key=True, autoincrement=True)
    nome = Column(String(80), nullable=False, unique=True)
    slug = Column(String(80), nullable=False, unique=True)
    ordem = Column(Integer, nullable=False, default=100)
    icone = Column(String(40), nullable=True)
    eh_diversos = Column(Boolean, nullable=False, default=False)
    ativo = Column(Boolean, nullable=False, default=True)
    criado_em = Column(DateTime, default=datetime.utcnow)

    categorias = relationship("Categoria", back_populates="classe_material")


class MigracaoAplicada(Base):
    __tablename__ = "migracao_aplicada"

    codigo = Column(String(80), primary_key=True)
    aplicado_em = Column(DateTime, nullable=False, default=datetime.utcnow)
    detalhes = Column(JSON, nullable=True)


class Categoria(Base):
    __tablename__ = "categoria"

    id = Column(Integer, primary_key=True, autoincrement=True)
    classe_id = Column(Integer, ForeignKey("classe_material.id", ondelete="RESTRICT"), nullable=True, index=True)
    classe = Column(String(80), nullable=False)
    subgrupo = Column(String(100), nullable=True)
    tipo = Column(String(100), nullable=False)
    unidade_padrao = Column(String(30), nullable=False)
    fator_embalagem_padrao = Column(Numeric(10, 3), default=1.000)

    classe_material = relationship("ClasseMaterial", back_populates="categorias")
    materiais = relationship("Material", back_populates="categoria")


class Material(Base):
    __tablename__ = "material"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    categoria_id = Column(Integer, ForeignKey("categoria.id"), nullable=True)
    descricao = Column(String(255), nullable=False)
    fabricante = Column(String(100), nullable=True)
    modelo_sku = Column(String(100), nullable=True)
    unidade_venda = Column(String(30), nullable=False)
    fator_embalagem = Column(Numeric(10, 3), default=1.000)
    foto_referencia_url = Column(Text, nullable=True)
    criado_em = Column(DateTime, default=datetime.utcnow)

    categoria = relationship("Categoria", back_populates="materiais")
    precos = relationship("PrecoCaptura", back_populates="material")
    itens_projeto = relationship("ItemProjeto", back_populates="material")
    itens_compra = relationship("ItemCompra", back_populates="material")


class PrecoCaptura(Base):
    __tablename__ = "preco_captura"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    material_id = Column(String(36), ForeignKey("material.id"), nullable=False)
    fornecedor_id = Column(Integer, ForeignKey("fornecedor.id"), nullable=False)
    usuario_id = Column(String(36), ForeignKey("usuario.id"), nullable=True)
    preco_vista = Column(Numeric(12, 2), nullable=False)
    preco_prazo = Column(Numeric(12, 2), nullable=True)
    preco_por_embalagem = Column(Numeric(12, 2), nullable=True)
    cobertura_por_embalagem = Column(Numeric(10, 3), nullable=True)
    observacoes = Column(Text, nullable=True)
    data_captura = Column(DateTime, default=datetime.utcnow)
    foto_etiqueta_url = Column(Text, nullable=True)

    material = relationship("Material", back_populates="precos")
    fornecedor = relationship("Fornecedor", back_populates="precos")
    usuario = relationship("Usuario", back_populates="precos_capturados")


class Cliente(Base):
    __tablename__ = "cliente"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    nome = Column(String(150), nullable=False)
    tipo = Column(String(50), default="Institucional")  # Institucional, Residencial, Comercial, Pessoal
    documento = Column(String(30), nullable=True)  # CNPJ / CPF
    contato_nome = Column(String(120), nullable=True)
    telefone = Column(String(30), nullable=True)
    email = Column(String(120), nullable=True)
    cidade = Column(String(100), nullable=True)
    observacoes = Column(Text, nullable=True)
    criado_em = Column(DateTime, default=datetime.utcnow)

    projetos_macro = relationship("ProjetoMacro", back_populates="cliente", cascade="all, delete-orphan")
    obras = relationship("Projeto", back_populates="cliente_rel")


class ProjetoMacro(Base):
    __tablename__ = "projeto_macro"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    cliente_id = Column(String(36), ForeignKey("cliente.id"), nullable=False)
    nome = Column(String(150), nullable=False)
    descricao = Column(Text, nullable=True)
    status = Column(String(30), default="Em Andamento")
    pasta_documentos = Column(Text, nullable=True)
    data_inicio = Column(Date, nullable=True)
    data_previsao_fim = Column(Date, nullable=True)
    criado_em = Column(DateTime, default=datetime.utcnow)

    cliente = relationship("Cliente", back_populates="projetos_macro")
    obras = relationship("Projeto", back_populates="projeto_macro")


class Projeto(Base):
    __tablename__ = "projeto"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    cliente_id = Column(String(36), ForeignKey("cliente.id"), nullable=True)
    projeto_macro_id = Column(String(36), ForeignKey("projeto_macro.id"), nullable=True)
    codigo_obra = Column(String(30), nullable=True)
    nome = Column(String(150), nullable=False)
    status = Column(String(30), default="Planejamento")
    tipo_obra = Column(String(60), nullable=True)  # Reforma, Ampliação, Construção Nova, Manutenção
    endereco_obra = Column(Text, nullable=True)
    responsavel_tecnico = Column(String(120), nullable=True)
    mestre_obra = Column(String(120), nullable=True)
    regime_contratacao = Column(String(60), nullable=True)
    area_total_m2 = Column(Numeric(10, 2), default=0.00)
    contingencia_percent = Column(Numeric(5, 2), default=10.00)
    data_inicio = Column(Date, nullable=True)
    data_previsao_fim = Column(Date, nullable=True)
    orcamento_teto = Column(Numeric(14, 2), default=0.00)
    orcamento_mao_obra = Column(Numeric(14, 2), default=0.00)
    orcamento_materiais = Column(Numeric(14, 2), default=0.00)
    reserva_tecnica = Column(Numeric(14, 2), default=0.00)
    descricao = Column(Text, nullable=True)
    observacoes_tecnicas = Column(Text, nullable=True)
    permissao_edicao_etapas = Column(Boolean, default=True)
    criado_em = Column(DateTime, default=datetime.utcnow)

    cliente_rel = relationship("Cliente", back_populates="obras")
    projeto_macro = relationship("ProjetoMacro", back_populates="obras")
    ambientes = relationship("Ambiente", back_populates="projeto", cascade="all, delete-orphan")
    cenarios = relationship("Cenario", back_populates="projeto", cascade="all, delete-orphan")
    servicos_mao_obra = relationship("ServicoMaoObra", back_populates="projeto")
    alocacoes_servico = relationship("ServicoAlocacaoFase", back_populates="projeto", cascade="all, delete-orphan")
    etapas = relationship("EtapaObra", back_populates="projeto", cascade="all, delete-orphan")
    plantas = relationship("PlantaProjeto", back_populates="projeto", cascade="all, delete-orphan")
    requisicoes = relationship("RequisicaoCampo", back_populates="projeto", cascade="all, delete-orphan")
    compras = relationship("Compra", back_populates="projeto")
    alocacoes_nf = relationship("NfAlocacaoFase", back_populates="projeto", cascade="all, delete-orphan")


class PlantaProjeto(Base):
    __tablename__ = "planta_projeto"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    projeto_id = Column(String(36), ForeignKey("projeto.id"), nullable=False)
    codigo_prancha = Column(String(50), nullable=False)  # ex: ARQ-01, HID-01
    titulo = Column(String(200), nullable=False)
    disciplina = Column(String(50), default="Arquitetura")  # Arquitetura, Hidráulica, Elétrica, Estrutural
    arquivo_url = Column(Text, nullable=True)
    criado_em = Column(DateTime, default=datetime.utcnow)

    projeto = relationship("Projeto", back_populates="plantas")
    versoes = relationship("VersaoPlanta", back_populates="planta", cascade="all, delete-orphan", order_by="desc(VersaoPlanta.criado_em)")
    ambientes = relationship("Ambiente", back_populates="planta")


class VersaoPlanta(Base):
    __tablename__ = "versao_planta"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    planta_id = Column(String(36), ForeignKey("planta_projeto.id"), nullable=False)
    revisao = Column(String(20), nullable=False)  # R00, R01, R02, R_ASBUILT
    data_emissao = Column(Date, default=date.today)
    autor_arquiteto = Column(String(120), nullable=True)
    aprovador_gestor = Column(String(120), nullable=True)
    status = Column(String(30), default="Vigente")  # Vigente, Em Revisão, Superada
    arquivo_pdf_url = Column(Text, nullable=True)
    notas_alteracao = Column(Text, nullable=True)
    metadados_extracao = Column(JSON, nullable=True)  # Cotas, áreas, memorial extraídos por IA
    criado_em = Column(DateTime, default=datetime.utcnow)

    planta = relationship("PlantaProjeto", back_populates="versoes")
    ambientes = relationship("Ambiente", back_populates="versao_planta")


class Ambiente(Base):
    __tablename__ = "ambiente"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    projeto_id = Column(String(36), ForeignKey("projeto.id"), nullable=False)
    nome = Column(String(100), nullable=False)
    area_piso = Column(Numeric(10, 2), default=0.00)
    area_parede = Column(Numeric(10, 2), default=0.00)
    perimetro = Column(Numeric(10, 2), default=0.00)
    planta_id = Column(String(36), ForeignKey("planta_projeto.id"), nullable=True)
    versao_planta_id = Column(String(36), ForeignKey("versao_planta.id"), nullable=True)
    coordenadas_quadrante = Column(String(100), nullable=True)  # ex: Eixo A-C / Parede Norte

    projeto = relationship("Projeto", back_populates="ambientes")
    itens_projeto = relationship("ItemProjeto", back_populates="ambiente", cascade="all, delete-orphan")
    planta = relationship("PlantaProjeto", back_populates="ambientes")
    versao_planta = relationship("VersaoPlanta", back_populates="ambientes")


class Cenario(Base):
    __tablename__ = "cenario"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    projeto_id = Column(String(36), ForeignKey("projeto.id"), nullable=False)
    nome = Column(String(150), nullable=False)
    ativo = Column(Boolean, default=True)

    projeto = relationship("Projeto", back_populates="cenarios")
    itens_projeto = relationship("ItemProjeto", back_populates="cenario", cascade="all, delete-orphan")


class ItemProjeto(Base):
    __tablename__ = "item_projeto"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    ambiente_id = Column(String(36), ForeignKey("ambiente.id"), nullable=False)
    material_id = Column(String(36), ForeignKey("material.id"), nullable=False)
    cenario_id = Column(String(36), ForeignKey("cenario.id"), nullable=False)
    qtd_necessaria_liquida = Column(Numeric(10, 2), default=0.00)
    margem_perda_pct = Column(Numeric(5, 2), default=10.00)
    qtd_calculada_bruta = Column(Numeric(10, 2), default=0.00)
    qtd_embalagem_fechada = Column(Integer, default=1)
    preco_unitario_estimado = Column(Numeric(12, 2), default=0.00)
    descricao_item = Column(String(255), nullable=True)
    fabricante_item = Column(String(120), nullable=True)
    classe_id = Column(Integer, ForeignKey("classe_material.id", ondelete="SET NULL"), nullable=True, index=True)
    classe_nome = Column(String(80), nullable=True)
    categoria_nome = Column(String(100), nullable=True)
    tipo_nome = Column(String(120), nullable=True)
    unidade = Column(String(20), default="un")
    loja_referencia = Column(String(120), nullable=True)
    origem_item = Column(String(30), default="orcamento_base")  # 'orcamento_base' | 'aditivo_compra' | 'substituicao'
    comprado_manual = Column(Boolean, default=False)
    observacoes = Column(Text, nullable=True)
    status_item = Column(String(30), default="ativo")  # 'ativo', 'devolvido', 'substituido'
    substitui_item_id = Column(String(36), ForeignKey("item_projeto.id"), nullable=True)
    motivo_devolucao = Column(Text, nullable=True)

    ambiente = relationship("Ambiente", back_populates="itens_projeto")
    material = relationship("Material", back_populates="itens_projeto")
    cenario = relationship("Cenario", back_populates="itens_projeto")
    itens_compra = relationship("ItemCompra", back_populates="item_projeto")


class ServicoMaoObra(Base):
    __tablename__ = "servico_mao_obra"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    cliente_id = Column(String(36), ForeignKey("cliente.id"), nullable=True)
    projeto_macro_id = Column(String(36), ForeignKey("projeto_macro.id"), nullable=True)
    projeto_id = Column(String(36), ForeignKey("projeto.id"), nullable=True)
    codigo_servico = Column(String(30), nullable=True)
    titulo = Column(String(200), nullable=True)
    prestador_nome = Column(String(120), nullable=False)
    prestador_contato = Column(String(120), nullable=True)
    cnpj_prestador = Column(String(30), nullable=True)
    escopo_etapa = Column(Text, nullable=False)
    categoria = Column(String(50), default="empreitada_global")
    regime = Column(String(40), default="empreitada_fechada")
    etapa_id = Column(String(36), nullable=True)
    ambiente_id = Column(String(36), nullable=True)
    unidade = Column(String(20), default="vb")
    quantidade = Column(Numeric(10, 2), default=1.00)
    valor_unitario = Column(Numeric(12, 2), default=0.00)
    valor_contratado = Column(Numeric(12, 2), nullable=False)
    valor_pago_acumulado = Column(Numeric(12, 2), default=0.00)
    percentual_executado = Column(Integer, default=0)
    data_inicio = Column(Date, nullable=True)
    data_previsao_fim = Column(Date, nullable=True)
    status = Column(String(30), default="A Iniciar")
    origem_documento = Column(String(30), default="orcamento")  # 'orcamento' | 'nfse' | 'manual'
    numero_nfse = Column(String(60), nullable=True)
    chave_acesso_nfse = Column(String(60), nullable=True)
    arquivo_repositorio_path = Column(Text, nullable=True)
    arquivo_hash_sha256 = Column(String(64), nullable=True)
    observacoes = Column(Text, nullable=True)
    criado_em = Column(DateTime, default=datetime.utcnow)
    atualizado_em = Column(DateTime, default=datetime.utcnow)

    cliente = relationship("Cliente")
    projeto = relationship("Projeto", back_populates="servicos_mao_obra")
    alocacoes = relationship("ServicoAlocacaoFase", back_populates="servico", cascade="all, delete-orphan")
    pagamentos = relationship("PagamentoMaoObra", back_populates="servico", cascade="all, delete-orphan")


class ServicoAlocacaoFase(Base):
    __tablename__ = "servico_alocacao_fase"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    servico_id = Column(String(36), ForeignKey("servico_mao_obra.id", ondelete="CASCADE"), nullable=False)
    projeto_id = Column(String(36), ForeignKey("projeto.id", ondelete="CASCADE"), nullable=False)
    ambiente_id = Column(String(36), ForeignKey("ambiente.id"), nullable=True)
    etapa_id = Column(String(36), nullable=True)
    criterio_split = Column(String(30), default="unico")  # 'unico', 'percentual', 'valor_manual'
    percentual_alocado = Column(Numeric(6, 3), default=100.000)
    valor_alocado = Column(Numeric(12, 2), nullable=False)
    observacoes = Column(Text, nullable=True)
    criado_em = Column(DateTime, default=datetime.utcnow)

    servico = relationship("ServicoMaoObra", back_populates="alocacoes")
    projeto = relationship("Projeto", back_populates="alocacoes_servico")


class PagamentoMaoObra(Base):
    __tablename__ = "pagamento_mao_obra"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    cliente_id = Column(String(36), ForeignKey("cliente.id"), nullable=True)
    projeto_id = Column(String(36), ForeignKey("projeto.id"), nullable=True)
    servico_mo_id = Column(String(36), ForeignKey("servico_mao_obra.id"), nullable=True)
    prestador_nome = Column(String(120), nullable=False)
    descricao_parcela = Column(String(200), nullable=True)
    data_pagamento = Column(Date, nullable=False)
    valor_pago = Column(Numeric(12, 2), nullable=False)
    forma_pagamento = Column(String(30), default="Pix")
    status = Column(String(20), default="Pago")  # 'Pago' | 'Programado' | 'Pendente'
    numero_nfse = Column(String(60), nullable=True)
    arquivo_comprovante_path = Column(Text, nullable=True)
    observacoes = Column(Text, nullable=True)
    criado_em = Column(DateTime, default=datetime.utcnow)

    servico = relationship("ServicoMaoObra", back_populates="pagamentos")


class Compra(Base):
    __tablename__ = "compra"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    cliente_id = Column(String(36), ForeignKey("cliente.id"), nullable=True)
    projeto_macro_id = Column(String(36), ForeignKey("projeto_macro.id"), nullable=True)
    projeto_id = Column(String(36), ForeignKey("projeto.id"), nullable=True)
    fornecedor_id = Column(Integer, ForeignKey("fornecedor.id"), nullable=False)
    numero_nf = Column(String(50), nullable=True)
    chave_acesso = Column(String(60), nullable=True)
    arquivo_hash_sha256 = Column(String(64), nullable=True)
    arquivo_repositorio_path = Column(Text, nullable=True)
    tipo_documento = Column(String(30), default="compra")  # 'compra' | 'devolucao_credito'
    status_fiscal = Column(String(30), default="ativa")  # 'ativa' | 'devolvida_parcial' | 'devolvida_credito' | 'estornada'
    credito_utilizado = Column(Numeric(12, 2), default=0.00)
    compra_origem_id = Column(String(36), ForeignKey("compra.id"), nullable=True)
    data_compra = Column(Date, default=date.today)
    valor_total = Column(Numeric(12, 2), nullable=False)
    valor_desconto_geral = Column(Numeric(12, 2), default=0.00)
    valor_frete = Column(Numeric(12, 2), default=0.00)
    forma_pagamento = Column(String(30), default="A Vista")
    quantidade_parcelas = Column(Integer, default=1)
    foto_nf_url = Column(Text, nullable=True)
    observacoes = Column(Text, nullable=True)
    criado_em = Column(DateTime, default=datetime.utcnow)

    cliente = relationship("Cliente")
    fornecedor = relationship("Fornecedor", back_populates="compras")
    projeto = relationship("Projeto", back_populates="compras")
    parcelas = relationship("ParcelaPagamento", back_populates="compra", cascade="all, delete-orphan")
    itens = relationship("ItemCompra", back_populates="compra", cascade="all, delete-orphan")
    alocacoes = relationship("NfAlocacaoFase", back_populates="compra", cascade="all, delete-orphan")


class NfAlocacaoFase(Base):
    __tablename__ = "nf_alocacao_fase"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    compra_id = Column(String(36), ForeignKey("compra.id", ondelete="CASCADE"), nullable=False)
    projeto_id = Column(String(36), ForeignKey("projeto.id", ondelete="CASCADE"), nullable=False)
    ambiente_id = Column(String(36), ForeignKey("ambiente.id"), nullable=True)
    criterio_split = Column(String(30), default="unico")  # 'unico', 'percentual', 'valor_manual', 'por_item'
    percentual_alocado = Column(Numeric(6, 3), default=100.000)
    valor_alocado = Column(Numeric(12, 2), nullable=False)
    observacoes = Column(Text, nullable=True)
    criado_em = Column(DateTime, default=datetime.utcnow)

    compra = relationship("Compra", back_populates="alocacoes")
    projeto = relationship("Projeto", back_populates="alocacoes_nf")


class ParcelaPagamento(Base):
    __tablename__ = "parcela_pagamento"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    compra_id = Column(String(36), ForeignKey("compra.id"), nullable=False)
    numero_parcela = Column(Integer, nullable=False)
    data_vencimento = Column(Date, nullable=False)
    valor_parcela = Column(Numeric(12, 2), nullable=False)
    data_pagamento_efetivo = Column(Date, nullable=True)
    status = Column(String(20), default="Pendente")

    compra = relationship("Compra", back_populates="parcelas")


class ItemCompra(Base):
    __tablename__ = "item_compra"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    compra_id = Column(String(36), ForeignKey("compra.id"), nullable=False)
    item_projeto_id = Column(String(36), ForeignKey("item_projeto.id"), nullable=True)
    projeto_id = Column(String(36), ForeignKey("projeto.id"), nullable=True)
    alocacao_id = Column(String(36), ForeignKey("nf_alocacao_fase.id"), nullable=True)
    material_id = Column(String(36), ForeignKey("material.id"), nullable=False)
    descricao_nf = Column(String(255), nullable=True)
    qtd_comprada = Column(Numeric(10, 2), nullable=False)
    preco_unitario_real = Column(Numeric(12, 2), nullable=False)
    qtd_devolvida = Column(Numeric(10, 2), default=0.00)
    valor_devolvido = Column(Numeric(12, 2), default=0.00)
    status_item_compra = Column(String(30), default="ativo")  # 'ativo' | 'devolvido_parcial' | 'devolvido'
    classe_id = Column(Integer, ForeignKey("classe_material.id", ondelete="SET NULL"), nullable=True, index=True)
    classe_classificacao = Column(String(80), nullable=True)

    compra = relationship("Compra", back_populates="itens")
    item_projeto = relationship("ItemProjeto", back_populates="itens_compra")
    material = relationship("Material", back_populates="itens_compra")
    devolucoes = relationship("ItemDevolucao", back_populates="item_compra", cascade="all, delete-orphan")


class ItemDevolucao(Base):
    __tablename__ = "item_devolucao"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    compra_devolucao_id = Column(String(36), ForeignKey("compra.id", ondelete="CASCADE"), nullable=False)
    item_compra_id = Column(String(36), ForeignKey("item_compra.id", ondelete="CASCADE"), nullable=False)
    projeto_id = Column(String(36), ForeignKey("projeto.id"), nullable=True)
    qtd_devolvida = Column(Numeric(10, 2), nullable=False)
    valor_unitario_base = Column(Numeric(12, 2), nullable=False)
    valor_desconto_proporcional = Column(Numeric(12, 2), default=0.00)
    valor_devolvido_liquido = Column(Numeric(12, 2), nullable=False)
    criado_em = Column(DateTime, default=datetime.utcnow)

    item_compra = relationship("ItemCompra", back_populates="devolucoes")
    compra_devolucao = relationship("Compra")


class CreditoFornecedor(Base):
    __tablename__ = "credito_fornecedor"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    cliente_id = Column(String(36), ForeignKey("cliente.id"), nullable=True)
    fornecedor_id = Column(Integer, ForeignKey("fornecedor.id"), nullable=False)
    projeto_origem_id = Column(String(36), ForeignKey("projeto.id"), nullable=True)
    compra_origem_id = Column(String(36), ForeignKey("compra.id"), nullable=True)
    compra_devolucao_id = Column(String(36), ForeignKey("compra.id"), nullable=True)
    valor_total = Column(Numeric(12, 2), nullable=False)
    valor_utilizado = Column(Numeric(12, 2), default=0.00)
    saldo_disponivel = Column(Numeric(12, 2), nullable=False)
    status = Column(String(30), default="disponivel")  # 'disponivel' | 'parcial' | 'utilizado' | 'cancelado'
    observacoes = Column(Text, nullable=True)
    criado_em = Column(DateTime, default=datetime.utcnow)

    fornecedor = relationship("Fornecedor")
    aplicacoes = relationship("CreditoAplicacao", back_populates="credito", cascade="all, delete-orphan")


class CreditoAplicacao(Base):
    __tablename__ = "credito_aplicacao"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    credito_id = Column(String(36), ForeignKey("credito_fornecedor.id", ondelete="CASCADE"), nullable=False)
    compra_destino_id = Column(String(36), ForeignKey("compra.id", ondelete="CASCADE"), nullable=False)
    valor_aplicado = Column(Numeric(12, 2), nullable=False)
    data_aplicacao = Column(Date, default=date.today)
    criado_em = Column(DateTime, default=datetime.utcnow)

    credito = relationship("CreditoFornecedor", back_populates="aplicacoes")
    compra_destino = relationship("Compra")


class EtapaObra(Base):
    __tablename__ = "etapa_obra"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    projeto_id = Column(String(36), ForeignKey("projeto.id"), nullable=False)
    nome_etapa = Column(String(255), nullable=False)
    semana_cronograma = Column(Integer, nullable=True)
    data_inicio_prevista = Column(Date, nullable=True)
    data_fim_prevista = Column(Date, nullable=True)
    percentual_concluido = Column(Integer, default=0)
    status = Column(String(30), default="Não Iniciada")
    responsavel = Column(String(120), nullable=True)
    orcamento_previsto = Column(Numeric(12, 2), nullable=True)
    peso_percentual = Column(Numeric(5, 2), nullable=True)
    observacoes = Column(Text, nullable=True)

    projeto = relationship("Projeto", back_populates="etapas")
    diarios = relationship("DiarioObraRDO", back_populates="etapa_obra")


class DiarioObraRDO(Base):
    __tablename__ = "diario_obra_rdo"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    etapa_obra_id = Column(String(36), ForeignKey("etapa_obra.id"), nullable=False)
    data_registro = Column(Date, default=date.today)
    condicoes_climaticas = Column(String(30), default="Bom")
    efetivo_pedreiros = Column(Integer, default=0)
    efetivo_ajudantes = Column(Integer, default=0)
    atividades_realizadas = Column(Text, nullable=False)
    ocorrencias_imprevistos = Column(Text, nullable=True)
    fotos_urls = Column(JSON, nullable=True)
    criado_em = Column(DateTime, default=datetime.utcnow)

    etapa_obra = relationship("EtapaObra", back_populates="diarios")


class RequisicaoCampo(Base):
    __tablename__ = "requisicao_campo"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    projeto_id = Column(String(36), ForeignKey("projeto.id"), nullable=False)
    remetente_nome = Column(String(120), nullable=False)  # ex: Wagner (Mestre de Obras)
    canal = Column(String(50), default="WhatsApp / N8N")  # WhatsApp / N8N, Chat Web, Terminal CLI
    texto_original = Column(Text, nullable=False)
    audio_url = Column(Text, nullable=True)
    status = Column(String(30), default="Recebido")  # Recebido, Processado, Aprovado, Rejeitado
    data_requisicao = Column(DateTime, default=datetime.utcnow)
    criado_em = Column(DateTime, default=datetime.utcnow)

    projeto = relationship("Projeto", back_populates="requisicoes")
    itens = relationship("ItemRequisicao", back_populates="requisicao", cascade="all, delete-orphan")


class ItemRequisicao(Base):
    __tablename__ = "item_requisicao"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    requisicao_id = Column(String(36), ForeignKey("requisicao_campo.id"), nullable=False)
    descricao_informal = Column(String(255), nullable=False)
    qtd_solicitada = Column(Numeric(10, 2), default=1.00)
    unidade_solicitada = Column(String(30), default="un")
    material_sugerido_id = Column(String(36), ForeignKey("material.id"), nullable=True)
    loja_sugerida_id = Column(Integer, ForeignKey("fornecedor.id"), nullable=True)
    status = Column(String(30), default="Pendente")  # Pendente, Homologado, Comprado

    requisicao = relationship("RequisicaoCampo", back_populates="itens")
    material_sugerido = relationship("Material")
    loja_sugerida = relationship("Fornecedor")


class RegistroAuditoria(Base):
    __tablename__ = "registro_auditoria"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    usuario_id = Column(String(36), nullable=True)
    usuario_nome = Column(String(120), nullable=False, default="Sistema")
    papel = Column(String(50), default="gestor")  # gestor, arquiteto, cliente, sistema_ia
    acao = Column(String(100), nullable=False)  # upload_planta, revisao_especificacao, requisicao_campo, etc
    entidade = Column(String(80), nullable=False)  # planta_projeto, item_projeto, compra, etc
    entidade_id = Column(String(36), nullable=True)
    detalhes = Column(JSON, nullable=True)
    data_hora = Column(DateTime, default=datetime.utcnow)
