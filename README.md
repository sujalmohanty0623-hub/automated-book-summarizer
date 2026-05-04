# Automated Book Summarization Tool

An AI-powered web application that generates summaries, key points, flashcards, and quizzes from PDF books or text input.

## Features
- **AI-Powered Summarization**: Uses Google Gemini API (Gemini 2.0 Flash / 1.5 Flash).
- **PDF Extraction**: Extracts text directly from uploaded PDF files.
- **Interactive Flashcards**: Flip cards to test your knowledge.
- **Quiz Generator**: Automatically generates multiple-choice questions.
- **Slides View**: A dedicated presentation mode for key points.
- **PDF Export**: Download the summary report as a styled PDF.

## Tech Stack
- **Backend**: Python (Flask)
- **Frontend**: HTML, Tailwind CSS, JavaScript
- **AI**: Google Gemini API

## Setup Instructions

1. **Clone the repository**:
   ```bash
   git clone <your-repo-url>
   cd automated-book-summarizer
   ```

2. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

3. **Configure API Key**:
   - Create a `.env` file in the root directory.
   - Add your Gemini API key: `GEMINI_API_KEY=your_key_here`

4. **Run the application**:
   ```bash
   python app.py
   ```
   Open `http://127.0.0.1:5000` in your browser.
