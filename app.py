"""
============================================================
Automated Book Summarization Tool — Flask Backend
============================================================
This is the main server file.  It handles:
  • File uploads (PDF) and text input
  • Text extraction from PDFs via PyPDF2
  • AI-powered summarization via Google Gemini API
  • PDF export of generated content

Run:  python app.py
Then open http://127.0.0.1:5000 in your browser.
============================================================
"""

import os
import json
import re
import tempfile
from io import BytesIO

from flask import (
    Flask,
    render_template,
    request,
    jsonify,
    send_file,
)
from dotenv import load_dotenv
from google import genai
from PyPDF2 import PdfReader
from fpdf import FPDF

# ----------------------------------------------------------
# Configuration
# ----------------------------------------------------------
load_dotenv()  # reads .env file in project root

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
client = genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 16 MB upload limit

# ----------------------------------------------------------
# Helpers
# ----------------------------------------------------------

def extract_text_from_pdf(file_storage):
    """Read all pages of an uploaded PDF and return the combined text."""
    reader = PdfReader(file_storage)
    text_parts = []
    for page in reader.pages:
        page_text = page.extract_text()
        if page_text:
            text_parts.append(page_text)
    return "\n".join(text_parts)


def build_prompt(text: str) -> str:
    """
    Build a single Gemini prompt that asks for all five outputs
    in one structured JSON response.
    """
    # Truncate very long texts to ~12 000 words to stay within token limits
    words = text.split()
    if len(words) > 12000:
        text = " ".join(words[:12000]) + "\n\n[Text truncated for length]"

    return f"""You are an expert book summarizer and educator.

Analyze the following text and produce ALL of the outputs listed below.
Return your answer as a single valid JSON object with exactly these keys
(no markdown fences, no extra text outside the JSON):

{{
  "short_summary": "A concise 3-5 sentence summary.",
  "detailed_summary": "A thorough multi-paragraph summary covering all main ideas.",
  "key_points": ["point 1", "point 2", "..."],
  "flashcards": [
    {{"question": "Q1", "answer": "A1"}},
    {{"question": "Q2", "answer": "A2"}}
  ],
  "quiz": [
    {{
      "question": "Quiz question?",
      "options": ["A) ...", "B) ...", "C) ...", "D) ..."],
      "correct": "A"
    }}
  ]
}}

Rules:
- Generate at least 5 key points.
- Generate at least 5 flashcards.
- Generate at least 5 quiz questions with 4 options each.
- The "correct" field must be just the letter (A, B, C, or D).
- Respond ONLY with the JSON object, nothing else.

--- TEXT START ---
{text}
--- TEXT END ---
"""


MODELS_TO_TRY = ["gemini-2.0-flash", "gemini-flash-latest", "gemini-1.5-flash-latest"]

def get_demo_data():
    """Return high-quality sample data for Demo Mode."""
    return {
        "short_summary": "This is a demo summary because the API key is missing or rate-limited. It shows how the tool works with a sample analysis of a book about productivity.",
        "detailed_summary": "In this demonstration, we explore the core concepts of effective time management. The text emphasizes the importance of 'Deep Work' and minimizing distractions to achieve peak cognitive performance. It suggests that by structuring our day into focused blocks, we can produce higher quality work in less time. Furthermore, it touches upon the '80/20 Rule', where 80% of results come from 20% of efforts, encouraging readers to identify and prioritize their most impactful tasks.",
        "key_points": [
            "Identify your 'Big Rocks' or most important tasks each morning.",
            "Utilize time-blocking to protect your focus from shallow interruptions.",
            "Apply the Pareto Principle (80/20 rule) to optimize your daily output.",
            "Practice the 'Two-Minute Rule': if it takes less than 2 mins, do it now.",
            "Review your progress weekly to adjust your strategy and goals."
        ],
        "flashcards": [
            {"question": "What is 'Deep Work'?", "answer": "The ability to focus without distraction on a cognitively demanding task."},
            {"question": "What is the 80/20 Rule?", "answer": "The principle that 80% of consequences come from 20% of causes."},
            {"question": "What should you do with a task that takes under 2 minutes?", "answer": "Perform it immediately rather than scheduling it."},
            {"question": "Why is weekly review important?", "answer": "It allows for reflection and course-correction of your productivity systems."},
            {"question": "What is 'time-blocking'?", "answer": "A productivity technique where you schedule every minute of your day into specific tasks."}
        ],
        "quiz": [
            {
                "question": "Which principle suggests that 20% of effort produces 80% of results?",
                "options": ["A) Newton's Law", "B) Pareto Principle", "C) Parkinson's Law", "D) Murphy's Law"],
                "correct": "B"
            },
            {
                "question": "What is the primary goal of Deep Work?",
                "options": ["A) Multitasking", "B) Answering emails faster", "C) Cognitive peak performance", "D) Working longer hours"],
                "correct": "C"
            }
        ],
        "is_demo": True
    }

def query_gemini(text: str) -> dict:
    """Send the text to Gemini and parse the structured JSON response.
    Tries multiple models as fallback. Returns Demo Data if all fail."""
    if not client:
        print("DEBUG: No API client initialized. Falling back to Demo Mode.")
        return get_demo_data()

    prompt = build_prompt(text)
    
    for model_name in MODELS_TO_TRY:
        try:
            print(f"DEBUG: Attempting AI analysis with {model_name}...")
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config={
                    "temperature": 0.4,
                    "max_output_tokens": 4096,
                },
            )

            if not response or not response.text:
                continue

            raw = response.text.strip()
            raw = re.sub(r"^```(?:json)?\s*", "", raw)
            raw = re.sub(r"\s*```$", "", raw)

            return json.loads(raw)

        except Exception as exc:
            print(f"DEBUG: {model_name} failed: {exc}")
            # If it's a quota or auth error, try the next model
            continue

    print("DEBUG: All AI models failed. Returning Demo Mode data.")
    return get_demo_data()


class PDFExporter(FPDF):
    """Small helper to export content as a styled PDF."""

    def header(self):
        self.set_font("Helvetica", "B", 14)
        self.cell(0, 10, "Book Summarization Report", align="C", new_x="LMARGIN", new_y="NEXT")
        self.ln(4)

    def chapter_title(self, title):
        self.set_font("Helvetica", "B", 12)
        self.set_fill_color(230, 230, 250)
        self.cell(0, 9, title, new_x="LMARGIN", new_y="NEXT", fill=True)
        self.ln(3)

    def chapter_body(self, body):
        self.set_font("Helvetica", "", 10)
        self.multi_cell(0, 6, body)
        self.ln(4)


# ----------------------------------------------------------
# Routes
# ----------------------------------------------------------

@app.route("/")
def home():
    """Render the main upload page."""
    return render_template("index.html")


@app.route("/slides")
def slides():
    """Render the slides / key-points popup window."""
    return render_template("slides.html")


@app.route("/upload", methods=["POST"])
def upload():
    """
    Accept either:
      • a PDF file  (form field 'file')
      • raw text     (form field 'text')
    Process through Gemini and return structured JSON.
    """
    text = ""

    # 1. Check for uploaded file
    if "file" in request.files:
        file = request.files["file"]
        if file and file.filename:
            if not file.filename.lower().endswith(".pdf"):
                return jsonify({"error": "Only PDF files are supported."}), 400
            try:
                text = extract_text_from_pdf(file)
            except Exception as exc:
                return jsonify({"error": f"Failed to read PDF: {exc}"}), 400

    # 2. Fall back to pasted text
    if not text:
        text = request.form.get("text", "").strip()

    if not text:
        return jsonify({"error": "Please upload a PDF or paste some text."}), 400

    if len(text.split()) < 20:
        return jsonify({"error": "Text is too short. Please provide at least 20 words."}), 400

    # 3. Call Gemini
    try:
        result = query_gemini(text)
    except Exception as exc:
        print(f"ERROR: Analysis failed: {exc}")
        return jsonify({"error": "The AI analysis failed. Please check your API key and network connection."}), 500

    return jsonify(result)


@app.route("/download-pdf", methods=["POST"])
def download_pdf():
    """Generate a PDF report from the summarization results."""
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "No data provided."}), 400

    pdf = PDFExporter()
    pdf.add_page()

    # Short Summary
    if data.get("short_summary"):
        pdf.chapter_title("Short Summary")
        pdf.chapter_body(data["short_summary"])

    # Detailed Summary
    if data.get("detailed_summary"):
        pdf.chapter_title("Detailed Summary")
        pdf.chapter_body(data["detailed_summary"])

    # Key Points
    if data.get("key_points"):
        pdf.chapter_title("Key Points")
        points = "\n".join(f"  * {p}" for p in data["key_points"])
        pdf.chapter_body(points)

    # Flashcards
    if data.get("flashcards"):
        pdf.chapter_title("Flashcards")
        fc_text = ""
        for i, fc in enumerate(data["flashcards"], 1):
            fc_text += f"Q{i}: {fc['question']}\nA{i}: {fc['answer']}\n\n"
        pdf.chapter_body(fc_text.strip())

    # Quiz
    if data.get("quiz"):
        pdf.chapter_title("Quiz Questions")
        quiz_text = ""
        for i, q in enumerate(data["quiz"], 1):
            quiz_text += f"{i}. {q['question']}\n"
            for opt in q["options"]:
                quiz_text += f"   {opt}\n"
            quiz_text += f"   Correct: {q['correct']}\n\n"
        pdf.chapter_body(quiz_text.strip())

    # Write to a BytesIO buffer
    buf = BytesIO()
    pdf.output(buf)
    buf.seek(0)

    return send_file(
        buf,
        mimetype="application/pdf",
        as_attachment=True,
        download_name="book_summary_report.pdf",
    )


# ----------------------------------------------------------
# Entry Point
# ----------------------------------------------------------
if __name__ == "__main__":
    print("\n  Book Summarization Tool")
    print("  =======================")
    print("  Open http://127.0.0.1:5000 in your browser.\n")
    app.run(debug=True, port=5000)
