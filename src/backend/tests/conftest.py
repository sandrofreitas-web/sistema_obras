import os
import sys
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+psycopg2://obras_user:obras_secure_pass_2026@127.0.0.1:5435/obras_test_db",
)
os.environ["DATABASE_URL"] = TEST_DATABASE_URL

from app.core.database import Base, get_db
from app.db.migrations_unicas import ensure_schema_migrations
from app.main import app, ensure_schema_migrations as ensure_legacy_schema_migrations
from app.services.taxonomia_service import ensure_taxonomia_canonica

test_engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


@pytest.fixture(scope="session", autouse=True)
def setup_test_database():
    """Cria schema completo e DDL aditivo no banco isolado de testes."""
    with test_engine.begin() as conn:
        # Limpeza inicial para testes determinísticos
        Base.metadata.drop_all(bind=conn)
    Base.metadata.create_all(bind=test_engine)
    # Aplicar migrações aditivas no engine de testes
    from app.main import engine as main_engine
    import app.main as main_mod
    orig_engine = main_mod.engine
    main_mod.engine = test_engine
    try:
        ensure_legacy_schema_migrations()
    finally:
        main_mod.engine = orig_engine
    ensure_schema_migrations(test_engine)
    yield


@pytest.fixture()
def db_session():
    """Entrega sessão limpa por teste truncando todas as tabelas entre casos."""
    table_names = [t.name for t in reversed(Base.metadata.sorted_tables)]
    with test_engine.begin() as conn:
        if table_names:
            conn.execute(text(f"TRUNCATE TABLE {', '.join(table_names)} RESTART IDENTITY CASCADE"))
    db = TestingSessionLocal()
    ensure_taxonomia_canonica(db)
    db.commit()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture()
def client(db_session, monkeypatch):
    """TestClient conectado à sessão PostgreSQL isolada (sem executar seeds no lifespan)."""
    monkeypatch.setattr("app.main.run_seeds", lambda db: None)

    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as tc:
        yield tc
    app.dependency_overrides.clear()
