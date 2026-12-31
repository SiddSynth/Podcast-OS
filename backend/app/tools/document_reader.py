import csv
from pypdf import PdfReader
from docx import Document
from backend.app.agents.transcript_parser import MAX_TRANSCRIPT_CHARS
from backend.app.tools.base import BaseDocumentReaderTool


class DocumentReaderTool(BaseDocumentReaderTool):
    def read_pdf(self, file_path: str) -> str:
        reader = PdfReader(file_path)
        if len(reader.pages) > 250:
            raise ValueError("PDF page limit is 250.")
        pages = []
        characters = 0
        for page in reader.pages:
            page_text = page.extract_text()
            if page_text:
                characters += len(page_text)
                if characters > MAX_TRANSCRIPT_CHARS:
                    raise ValueError("Extracted text exceeds the workspace limit.")
                pages.append(page_text)
        text = "\n".join(pages).strip()
        if not text:
            raise ValueError("PDF contains no extractable text (it may be scanned or image-only).")
        return text

    def read_docx(self, file_path: str) -> str:
        doc = Document(file_path)
        parts = [p.text for p in doc.paragraphs if p.text and p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                cells = [c.text.strip() for c in row.cells if c.text.strip()]
                if cells:
                    parts.append(" | ".join(cells))
        text = "\n".join(parts).strip()
        if text:
            return text
        raise ValueError("DOCX file contains no readable paragraph text.")

    def read_csv(self, file_path: str) -> str:
        rows = []
        with open(file_path, mode="r", encoding="utf-8", errors="replace") as f:
            reader = csv.reader(f)
            for row in reader:
                rows.append(", ".join(row))
        text = "\n".join(rows).strip()
        if not text:
            raise ValueError("CSV file is empty.")
        return text

    def read_text(self, file_path: str) -> str:
        with open(file_path, mode="r", encoding="utf-8", errors="replace") as f:
            text = f.read().strip()
        if not text:
            raise ValueError("Text file is empty.")
        return text
