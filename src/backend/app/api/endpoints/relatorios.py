from io import BytesIO
from typing import Literal, Optional
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.relatorio_executivo_service import build_relatorio_executivo
from app.services.relatorio_pdf_builder import build_relatorio_executivo_pdf

router = APIRouter()


def _parse_projeto_ids(projeto_ids: Optional[str]) -> Optional[list]:
    if not projeto_ids:
        return None
    return [p.strip() for p in projeto_ids.split(",") if p and p.strip()]


@router.get("/relatorios/executivo")
def get_relatorio_executivo(
    cliente_id: Optional[str] = Query(default=None),
    projeto_ids: Optional[str] = Query(default=None, description="CSV de IDs de fases selecionadas"),
    visao: Literal["executiva", "analitica"] = Query(default="executiva"),
    db: Session = Depends(get_db),
):
    """Retorna o balanço executivo unificado por fase(s) ou cliente (fonte única para tela e PDF)."""
    return build_relatorio_executivo(
        db=db,
        cliente_id=cliente_id,
        projeto_ids=_parse_projeto_ids(projeto_ids),
        visao=visao,
    )


@router.get("/relatorios/executivo/pdf")
def get_relatorio_executivo_pdf(
    cliente_id: Optional[str] = Query(default=None),
    projeto_ids: Optional[str] = Query(default=None, description="CSV de IDs de fases selecionadas"),
    visao: Literal["executiva", "analitica"] = Query(default="executiva"),
    db: Session = Depends(get_db),
):
    """Gera e transmite PDF A4 institucional via ReportLab (execução síncrona em threadpool)."""
    payload = build_relatorio_executivo(
        db=db,
        cliente_id=cliente_id,
        projeto_ids=_parse_projeto_ids(projeto_ids),
        visao=visao,
    )
    pdf_bytes, filename = build_relatorio_executivo_pdf(payload)
    return StreamingResponse(
        BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
