import os
import re
import unicodedata
from io import BytesIO
from typing import Any, Dict, List, Tuple
from xml.sax.saxutils import escape

from app.services.relatorio_executivo_service import now_sao_paulo

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


_FONTS_REGISTERED = False
_FONT_REGULAR = "Helvetica"
_FONT_BOLD = "Helvetica-Bold"


def _ensure_fonts() -> Tuple[str, str]:
    """Registra fonte TTF UTF-8 (DejaVu/Arial) se disponível; senão usa Helvetica."""
    global _FONTS_REGISTERED, _FONT_REGULAR, _FONT_BOLD
    if _FONTS_REGISTERED:
        return _FONT_REGULAR, _FONT_BOLD

    candidates = [
        ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "DejaVuSans", "DejaVuSans-Bold"),
        ("C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/arialbd.ttf", "ArialUTF8", "ArialUTF8-Bold"),
    ]
    for reg_path, bold_path, reg_name, bold_name in candidates:
        if os.path.exists(reg_path) and os.path.exists(bold_path):
            try:
                pdfmetrics.registerFont(TTFont(reg_name, reg_path))
                pdfmetrics.registerFont(TTFont(bold_name, bold_path))
                _FONT_REGULAR = reg_name
                _FONT_BOLD = bold_name
                break
            except Exception:
                continue
    _FONTS_REGISTERED = True
    return _FONT_REGULAR, _FONT_BOLD


def sanitize_slug(raw: str) -> str:
    """Normaliza identificador para ASCII seguro em Content-Disposition."""
    nfkd = unicodedata.normalize("NFKD", (raw or "obra").strip())
    ascii_str = "".join(ch for ch in nfkd if not unicodedata.combining(ch)).lower()
    slug = re.sub(r"[^a-z0-9_-]+", "-", ascii_str).strip("-_")
    return slug[:60] or "obra"


def _fmt_brl(val: Any) -> str:
    v = float(val or 0.0)
    neg = v < 0
    s = f"{abs(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"-R$ {s}" if neg else f"R$ {s}"


def _safe_p(text: Any, style: ParagraphStyle) -> Paragraph:
    raw = str(text if text is not None else "")
    if _FONT_REGULAR == "Helvetica":
        # Garantir compatibilidade WinAnsi caso não haja TTF UTF-8 no sistema
        raw = raw.replace("—", "-").replace("–", "-").replace("×", "x")
    return Paragraph(escape(raw), style)


class NumberedCanvas(canvas.Canvas):
    """Canvas de duas passagens para renderizar cabeçalho e rodapé 'Página X de Y'."""

    def __init__(self, *args, header_title: str = "", generated_label: str = "", font_name: str = "Helvetica", **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states: List[dict] = []
        self._header_title = header_title
        self._generated_label = generated_label
        self._font_name = font_name

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self._draw_chrome(num_pages)
            super().showPage()
        super().save()

    def _draw_chrome(self, page_count: int):
        w, h = A4
        self.saveState()
        self.setFont(self._font_name, 7.5)
        self.setFillColor(colors.HexColor("#475569"))
        self.drawString(14 * mm, h - 10 * mm, self._header_title[:95])
        self.drawRightString(w - 14 * mm, h - 10 * mm, self._generated_label)
        self.setStrokeColor(colors.HexColor("#CBD5E1"))
        self.setLineWidth(0.5)
        self.line(14 * mm, h - 12 * mm, w - 14 * mm, h - 12 * mm)
        self.line(14 * mm, 12 * mm, w - 14 * mm, 12 * mm)
        self.drawString(14 * mm, 8 * mm, "Sistema de Obras - Prestação de Contas Executiva")
        self.drawRightString(w - 14 * mm, 8 * mm, f"Página {self._pageNumber} de {page_count}")
        self.restoreState()


def _styled_table(data: List[List[Any]], col_widths: List[float], right_cols: List[int], font_reg: str, font_bold: str) -> Table:
    tbl = Table(data, colWidths=col_widths, repeatRows=1)
    cmds = [
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), font_bold),
        ("FONTNAME", (0, 1), (-1, -1), font_reg),
        ("FONTSIZE", (0, 0), (-1, 0), 8),
        ("FONTSIZE", (0, 1), (-1, -1), 7.5),
        ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#CBD5E1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 3.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
    ]
    for ci in right_cols:
        cmds.append(("ALIGN", (ci, 0), (ci, -1), "RIGHT"))
    tbl.setStyle(TableStyle(cmds))
    return tbl


def build_relatorio_executivo_pdf(payload: Dict[str, Any]) -> Tuple[bytes, str]:
    """Gera PDF A4 vetorial determinístico a partir do payload de relatorio_executivo_service."""
    font_reg, font_bold = _ensure_fonts()
    cab = payload["cabecalho"]
    sumario = payload["sumario_executivo"]
    pend = payload["pendencias_e_ressalvas"]

    fases_sel = cab.get("fases_selecionadas", [])
    if len(fases_sel) == 1:
        raw_slug = fases_sel[0].get("codigo_obra") or fases_sel[0].get("nome") or fases_sel[0].get("id")
    else:
        raw_slug = f"{cab.get('cliente_nome', 'obra')}-consolidado"
    slug = sanitize_slug(raw_slug)
    dt_sp = now_sao_paulo()
    filename = f"relatorio_executivo_{slug}_{dt_sp.strftime('%Y%m%d')}.pdf"
    generated_label = dt_sp.strftime("%d/%m/%Y %H:%M")

    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"Relatório Executivo - {cab.get('cliente_nome', 'Obra')}",
    )

    styles = getSampleStyleSheet()
    st_title = ParagraphStyle("TitleEx", parent=styles["Heading1"], fontName=font_bold, fontSize=14, leading=17, textColor=colors.HexColor("#0F172A"), spaceAfter=4)
    st_h2 = ParagraphStyle("H2Ex", parent=styles["Heading2"], fontName=font_bold, fontSize=10.5, leading=13, textColor=colors.HexColor("#1E293B"), spaceBefore=8, spaceAfter=4)
    st_body = ParagraphStyle("BodyEx", parent=styles["Normal"], fontName=font_reg, fontSize=8, leading=10.5, textColor=colors.HexColor("#334155"))
    st_cell = ParagraphStyle("CellEx", parent=styles["Normal"], fontName=font_reg, fontSize=7.2, leading=9, textColor=colors.HexColor("#1E293B"))
    st_cell_r = ParagraphStyle("CellREx", parent=st_cell, alignment=2)

    story: List[Any] = []
    fases_label = ", ".join((f.get("codigo_obra") or f.get("nome")) for f in fases_sel)
    visao_label = "Analítica Completa" if cab.get("visao") == "analitica" else "Executiva"

    story.append(_safe_p(f"Relatório Executivo de Obra — {cab.get('cliente_nome', '')}", st_title))
    story.append(_safe_p(
        f"Projeto Macro: {cab.get('projeto_macro', '')} | Fases: {fases_label} | Status: {cab.get('status_relatorio', '')} | Visão: {visao_label}",
        st_body,
    ))
    story.append(_safe_p(f"Responsável Técnico: {cab.get('responsavel_tecnico', 'Não informado')}", st_body))
    story.append(Spacer(1, 5 * mm))

    # 1. Sumário Executivo
    story.append(_safe_p("1. Sumário Executivo Consolidado", st_h2))
    sum_rows = [
        ["Indicador", "Previsto / Teto", "Realizado / Comprometido", "Saldo / Desvio"],
        [
            _safe_p("Materiais (WBS vs NFs Líquidas)", st_cell),
            _fmt_brl(sumario["materiais_orcado_teto"]),
            _fmt_brl(sumario["materiais_realizado_liquido"]),
            _fmt_brl(round(sumario["materiais_orcado_teto"] - sumario["materiais_realizado_liquido"], 2)),
        ],
        [
            _safe_p("Serviços / Mão de Obra (Pago: " + _fmt_brl(sumario["servicos_pago"]) + ")", st_cell),
            _fmt_brl(sumario["servicos_orcado_teto"]),
            _fmt_brl(sumario["servicos_contratado"]),
            _fmt_brl(round(sumario["servicos_orcado_teto"] - sumario["servicos_contratado"], 2)),
        ],
        [
            _safe_p(f"TOTAL GLOBAL (Desvio {sumario['desvio_pct']:.1f}% | Avanço {sumario['avanco_fisico_medio']:.1f}%)", st_cell),
            _fmt_brl(sumario["total_orcado_global"]),
            _fmt_brl(sumario["total_realizado_comprometido"]),
            _fmt_brl(sumario["saldo_global"]),
        ],
    ]
    story.append(_styled_table(sum_rows, [72 * mm, 36 * mm, 40 * mm, 34 * mm], [1, 2, 3], font_reg, font_bold))

    # 2. Resumo por Fase
    story.append(_safe_p("2. Balanço por Fase Selecionada", st_h2))
    fase_rows: List[List[Any]] = [["Fase", "Mat. Teto", "Mat. Realizado", "Serv. Contr.", "Serv. Pago", "Total Compr.", "Avanço"]]
    for pf in payload.get("por_fase", []):
        fase_rows.append([
            _safe_p(f"{pf.get('codigo_obra') or ''} {pf.get('nome', '')}".strip(), st_cell),
            _fmt_brl(pf["materiais_orcado_teto"]),
            _fmt_brl(pf["materiais_realizado_liquido"]),
            _fmt_brl(pf["servicos_contratado"]),
            _fmt_brl(pf["servicos_pago"]),
            _fmt_brl(pf["total_realizado_comprometido"]),
            f"{pf['avanco_fisico_pct']:.1f}%",
        ])
    story.append(_styled_table(fase_rows, [48 * mm, 23 * mm, 24 * mm, 23 * mm, 22 * mm, 25 * mm, 17 * mm], [1, 2, 3, 4, 5, 6], font_reg, font_bold))

    # 3. Previsto x Realizado por Classe (Taxonomia Única)
    story.append(_safe_p("3. Matriz de Materiais por Classe (Previsto WBS x Realizado NFs)", st_h2))
    cl_rows: List[List[Any]] = [["Classe Canônica", "Previsto WBS", "Realizado NFs", "Desvio (R$)", "Desvio (%)", "Status"]]
    for pc in payload.get("por_classe", []):
        cl_rows.append([
            _safe_p(pc["classe"], st_cell),
            _fmt_brl(pc["planejado"]),
            _fmt_brl(pc["realizado"]),
            _fmt_brl(pc["desvio"]),
            f"{pc['desvio_pct']:.1f}%",
            pc["status"].upper(),
        ])
    story.append(_styled_table(cl_rows, [62 * mm, 27 * mm, 27 * mm, 26 * mm, 19 * mm, 21 * mm], [1, 2, 3, 4], font_reg, font_bold))

    # 4. Notas Fiscais Aplicadas
    story.append(_safe_p("4. Notas Fiscais Aplicadas ao Escopo", st_h2))
    nf_rows: List[List[Any]] = [["Data", "NF / Doc", "Fornecedor", "Fases", "Valor NF", "Alocado Escopo", "Obs."]]
    for nf in payload.get("notas_fiscais", []):
        obs = "DEV/CRÉD" if nf["tipo_documento"] == "devolucao_credito" else ("Rateada" if nf["rateada"] else "Direta")
        nf_rows.append([
            nf["data_compra"],
            _safe_p(nf["numero_nf"], st_cell),
            _safe_p(nf["fornecedor_nome"], st_cell),
            _safe_p(", ".join(nf["fases_alocadas"]), st_cell),
            _fmt_brl(nf["valor_total_nf"]),
            _fmt_brl(nf["valor_alocado_escopo"]),
            obs,
        ])
    if len(nf_rows) == 1:
        nf_rows.append(["-", "Nenhuma NF no escopo", "-", "-", "-", "-", "-"])
    story.append(_styled_table(nf_rows, [20 * mm, 25 * mm, 45 * mm, 26 * mm, 24 * mm, 25 * mm, 17 * mm], [4, 5], font_reg, font_bold))

    # 5. Serviços Classificados
    story.append(_safe_p("5. Serviços / Mão de Obra Classificados", st_h2))
    srv_rows: List[List[Any]] = [["Categoria", "Serviço / Escopo", "Prestador", "Fases", "Contratado", "Pago", "Saldo"]]
    for sv in payload.get("servicos", []):
        srv_rows.append([
            _safe_p(sv["categoria"], st_cell),
            _safe_p(sv["titulo"], st_cell),
            _safe_p(sv["prestador_nome"], st_cell),
            _safe_p(", ".join(sv["fases_alocadas"]), st_cell),
            _fmt_brl(sv["contratado_escopo"]),
            _fmt_brl(sv["pago_escopo"]),
            _fmt_brl(sv["saldo_escopo"]),
        ])
    if len(srv_rows) == 1:
        srv_rows.append(["-", "Nenhum serviço alocado", "-", "-", "-", "-", "-"])
    story.append(_styled_table(srv_rows, [26 * mm, 46 * mm, 31 * mm, 22 * mm, 20 * mm, 19 * mm, 18 * mm], [4, 5, 6], font_reg, font_bold))

    # 6. Pendências & Ressalvas
    story.append(_safe_p("6. Quadro de Pendências, Rateios e Créditos", st_h2))
    pend_rows: List[List[Any]] = [
        ["Item / Ressalva", "Quantidade", "Valor Associado"],
        [
            _safe_p("Itens de NF avulsos sem vínculo WBS (pendentes de conciliação)", st_cell),
            str(pend["itens_avulsos_sem_wbs"]["count"]),
            _fmt_brl(pend["itens_avulsos_sem_wbs"]["valor_total"]),
        ],
        [
            _safe_p("Itens em rateio proporcional multi-fase (vínculo WBS unitário N/A)", st_cell),
            str(pend["itens_rateados_proporcionais"]["count"]),
            _fmt_brl(pend["itens_rateados_proporcionais"]["valor_total"]),
        ],
        [
            _safe_p("Itens WBS previstos ainda pendentes/parciais", st_cell),
            str(pend["itens_wbs_pendentes"]["count"]),
            _fmt_brl(pend["itens_wbs_pendentes"]["valor_previsto_pendente"]),
        ],
        [
            _safe_p("Créditos em loja disponíveis no cliente (escopo cliente)", st_cell),
            str(len(pend["creditos_loja_cliente"]["creditos"])),
            _fmt_brl(pend["creditos_loja_cliente"]["saldo_total"]),
        ],
        [
            _safe_p("Parcelas futuras comprometidas (NFs + saldo de serviços)", st_cell),
            "-",
            _fmt_brl(pend["parcelas_futuras_comprometidas"]["total"]),
        ],
    ]
    story.append(_styled_table(pend_rows, [118 * mm, 26 * mm, 38 * mm], [1, 2], font_reg, font_bold))

    # 7. Visão Analítica Completa (quando solicitada)
    det = payload.get("detalhamento_analitico")
    if det:
        story.append(_safe_p("7. Detalhamento Analítico — Itens do Orçamento WBS", st_h2))
        wbs_rows: List[List[Any]] = [["Fase", "Item WBS", "Classe", "Previsto", "Realizado", "Desvio", "Status"]]
        for w in det.get("itens_wbs", []):
            wbs_rows.append([
                _safe_p(w["codigo_obra"], st_cell),
                _safe_p(w["material_nome"], st_cell),
                _safe_p(w["classe"], st_cell),
                _fmt_brl(w["valor_orcado"]),
                _fmt_brl(w["valor_realizado_liquido"]),
                _fmt_brl(w["desvio_valor"]),
                w["status_suprimento"].upper(),
            ])
        if len(wbs_rows) == 1:
            wbs_rows.append(["-", "Sem itens WBS", "-", "-", "-", "-", "-"])
        story.append(_styled_table(wbs_rows, [20 * mm, 56 * mm, 30 * mm, 20 * mm, 20 * mm, 19 * mm, 17 * mm], [3, 4, 5], font_reg, font_bold))

        story.append(_safe_p("8. Detalhamento Analítico — Itens Faturados por NF", st_h2))
        it_rows: List[List[Any]] = [["NF / Data", "Fase", "Descrição", "Qtd Líq.", "Valor Líq.", "Vínculo WBS", "Classe"]]
        for it in det.get("itens_nf", []):
            it_rows.append([
                _safe_p(f"{it['numero_nf']} ({it['data_compra']})", st_cell),
                _safe_p(it["codigo_obra"], st_cell),
                _safe_p(it["descricao_nf"], st_cell),
                f"{float(it['qtd_liquida'] or 0):g}",
                _fmt_brl(it["valor_liquido"]),
                _safe_p(it["vinculo_wbs"], st_cell),
                _safe_p(it["classe"], st_cell),
            ])
        if len(it_rows) == 1:
            it_rows.append(["-", "-", "Sem itens de NF detalhados", "-", "-", "-", "-"])
        story.append(_styled_table(it_rows, [28 * mm, 16 * mm, 46 * mm, 14 * mm, 22 * mm, 31 * mm, 25 * mm], [3, 4], font_reg, font_bold))

    doc.build(
        story,
        canvasmaker=lambda *args, **kwargs: NumberedCanvas(
            *args,
            header_title=f"Relatório Executivo - {cab.get('cliente_nome', '')} ({cab.get('status_relatorio', '')})",
            generated_label=generated_label,
            font_name=font_reg,
            **kwargs,
        ),
    )
    return buf.getvalue(), filename
