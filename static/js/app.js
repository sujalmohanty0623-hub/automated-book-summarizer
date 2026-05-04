/**
 * ============================================================
 * Automated Book Summarization Tool — Frontend Logic
 * ============================================================
 * Handles:
 *   • Drag-and-drop & file selection
 *   • AJAX upload via fetch
 *   • Tab switching
 *   • Rendering results (summary, key points, flashcards, quiz)
 *   • Copy-to-clipboard
 *   • PDF download
 *   • Opening slides in a popup window
 * ============================================================
 */

// ----------------------------------------------------------
// Global state
// ----------------------------------------------------------
let currentData = null;   // holds the latest Gemini response
let selectedFile = null;  // holds the File object from drag/drop or picker

// ----------------------------------------------------------
// DOM Ready
// ----------------------------------------------------------
document.addEventListener("DOMContentLoaded", () => {
    initDropZone();
    initTabs();
    initForm();
});

// ----------------------------------------------------------
// Drag-and-Drop Zone
// ----------------------------------------------------------
function initDropZone() {
    const zone = document.getElementById("dropZone");
    const fileInput = document.getElementById("fileInput");
    const fileLabel = document.getElementById("fileLabel");

    if (!zone) return;

    // Click to open file picker
    zone.addEventListener("click", () => fileInput.click());

    // Drag events
    zone.addEventListener("dragover", (e) => {
        e.preventDefault();
        zone.classList.add("drag-over");
    });
    zone.addEventListener("dragleave", () => {
        zone.classList.remove("drag-over");
    });
    zone.addEventListener("drop", (e) => {
        e.preventDefault();
        zone.classList.remove("drag-over");
        const files = e.dataTransfer.files;
        if (files.length) handleFile(files[0], fileLabel);
    });

    // File picker change
    fileInput.addEventListener("change", () => {
        if (fileInput.files.length) handleFile(fileInput.files[0], fileLabel);
    });
}

function handleFile(file, label) {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
        showToast("Only PDF files are supported.", "error");
        selectedFile = null;
        label.textContent = "Drag & drop a PDF here, or click to browse";
        return;
    }
    selectedFile = file;
    label.innerHTML = `<span class="text-indigo-400 font-medium">📄 ${file.name}</span> <span class="text-slate-400">(${(file.size / 1024).toFixed(1)} KB)</span>`;
}

// ----------------------------------------------------------
// Tabs
// ----------------------------------------------------------
function initTabs() {
    const btns = document.querySelectorAll(".tab-btn");
    btns.forEach((btn) => {
        btn.addEventListener("click", () => {
            // Deactivate all
            btns.forEach((b) => b.classList.remove("active"));
            document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
            // Activate clicked
            btn.classList.add("active");
            const panel = document.getElementById(btn.dataset.tab);
            if (panel) panel.classList.add("active");
        });
    });
}

// ----------------------------------------------------------
// Form Submission
// ----------------------------------------------------------
function initForm() {
    const form = document.getElementById("uploadForm");
    if (!form) return;

    form.addEventListener("submit", async (e) => {
        e.preventDefault();

        const textInput = document.getElementById("textInput").value.trim();

        // Validation
        if (!selectedFile && !textInput) {
            showToast("Please upload a PDF or paste some text.", "error");
            return;
        }

        // Build FormData
        const fd = new FormData();
        if (selectedFile) {
            fd.append("file", selectedFile);
        }
        if (textInput) {
            fd.append("text", textInput);
        }

        // Show loading overlay
        showLoading(true);

        try {
            const res = await fetch("/upload", { method: "POST", body: fd });
            const data = await res.json();

            if (!res.ok) {
                showToast(data.error || "Something went wrong.", "error");
                return;
            }

            currentData = data;
            renderResults(data);
            showToast("Analysis complete!", "success");

            // Scroll to results
            document.getElementById("results").scrollIntoView({ behavior: "smooth" });
        } catch (err) {
            showToast("Network error. Is the server running?", "error");
            console.error(err);
        } finally {
            showLoading(false);
        }
    });
}

// ----------------------------------------------------------
// Render Results
// ----------------------------------------------------------
function renderResults(data) {
    const resultsSection = document.getElementById("results");
    resultsSection.classList.remove("hidden");

    // Summaries
    document.getElementById("shortSummary").textContent = data.short_summary || "N/A";
    document.getElementById("detailedSummary").textContent = data.detailed_summary || "N/A";

    // Key Points
    const kpList = document.getElementById("keyPointsList");
    kpList.innerHTML = "";
    (data.key_points || []).forEach((point, i) => {
        const li = document.createElement("li");
        li.className = "flex items-start gap-3 p-3 rounded-lg bg-white/[0.03] border border-white/[0.06]";
        li.style.animationDelay = `${i * 0.07}s`;
        li.classList.add("fade-in");
        li.innerHTML = `
            <span class="mt-1 flex-shrink-0 w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs font-bold">${i + 1}</span>
            <span class="text-slate-300 leading-relaxed">${point}</span>`;
        kpList.appendChild(li);
    });

    // Flashcards
    const fcGrid = document.getElementById("flashcardsGrid");
    fcGrid.innerHTML = "";
    (data.flashcards || []).forEach((fc, i) => {
        const card = document.createElement("div");
        card.className = "flashcard fade-in";
        card.style.animationDelay = `${i * 0.08}s`;
        card.onclick = () => card.classList.toggle("flipped");
        card.innerHTML = `
            <div class="flashcard-inner">
                <div class="flashcard-front">
                    <div>
                        <div class="text-xs text-indigo-400 mb-2 font-semibold uppercase tracking-wider">Question</div>
                        <div>${fc.question}</div>
                    </div>
                </div>
                <div class="flashcard-back">
                    <div>
                        <div class="text-xs text-emerald-400 mb-2 font-semibold uppercase tracking-wider">Answer</div>
                        <div>${fc.answer}</div>
                    </div>
                </div>
            </div>`;
        fcGrid.appendChild(card);
    });

    // Quiz
    const quizContainer = document.getElementById("quizContainer");
    quizContainer.innerHTML = "";
    (data.quiz || []).forEach((q, qi) => {
        const block = document.createElement("div");
        block.className = "p-5 rounded-xl bg-white/[0.03] border border-white/[0.06] space-y-3 fade-in";
        block.style.animationDelay = `${qi * 0.08}s`;

        let optionsHTML = "";
        q.options.forEach((opt) => {
            const letter = opt.charAt(0);
            optionsHTML += `<button class="quiz-option" data-letter="${letter}" onclick="checkAnswer(this, '${q.correct}', ${qi})">${opt}</button>`;
        });

        block.innerHTML = `
            <p class="font-medium text-slate-200"><span class="text-indigo-400 mr-2">Q${qi + 1}.</span>${q.question}</p>
            <div class="space-y-2" id="quiz-q${qi}">${optionsHTML}</div>
            <p class="text-sm font-medium hidden" id="quiz-feedback-${qi}"></p>`;
        quizContainer.appendChild(block);
    });

    // Show action buttons
    document.getElementById("actionButtons").classList.remove("hidden");

    // Demo Mode Notification
    if (data.is_demo) {
        showToast("Running in Demo Mode (API Key issues or rate-limited)", "error");
    }
}

// ----------------------------------------------------------
// Quiz Answer Checking
// ----------------------------------------------------------
function checkAnswer(btn, correct, qIndex) {
    const container = document.getElementById(`quiz-q${qIndex}`);
    const feedback = document.getElementById(`quiz-feedback-${qIndex}`);
    const buttons = container.querySelectorAll(".quiz-option");

    // Disable all buttons
    buttons.forEach((b) => {
        b.disabled = true;
        if (b.dataset.letter === correct) {
            b.classList.add("correct");
        }
    });

    if (btn.dataset.letter === correct) {
        feedback.textContent = "✅ Correct!";
        feedback.className = "text-sm font-medium text-emerald-400";
    } else {
        btn.classList.add("wrong");
        feedback.textContent = `❌ Wrong — Correct answer: ${correct}`;
        feedback.className = "text-sm font-medium text-red-400";
    }
    feedback.classList.remove("hidden");
}

// ----------------------------------------------------------
// Copy to Clipboard
// ----------------------------------------------------------
function copyToClipboard() {
    if (!currentData) return;

    let text = "=== SHORT SUMMARY ===\n" + (currentData.short_summary || "") + "\n\n";
    text += "=== DETAILED SUMMARY ===\n" + (currentData.detailed_summary || "") + "\n\n";
    text += "=== KEY POINTS ===\n";
    (currentData.key_points || []).forEach((p, i) => { text += `${i + 1}. ${p}\n`; });
    text += "\n=== FLASHCARDS ===\n";
    (currentData.flashcards || []).forEach((fc, i) => { text += `Q${i + 1}: ${fc.question}\nA${i + 1}: ${fc.answer}\n\n`; });
    text += "=== QUIZ ===\n";
    (currentData.quiz || []).forEach((q, i) => {
        text += `${i + 1}. ${q.question}\n`;
        q.options.forEach((o) => { text += `   ${o}\n`; });
        text += `   Correct: ${q.correct}\n\n`;
    });

    navigator.clipboard.writeText(text).then(() => {
        showToast("Copied to clipboard!", "success");
    }).catch(() => {
        showToast("Failed to copy.", "error");
    });
}

// ----------------------------------------------------------
// Download PDF
// ----------------------------------------------------------
async function downloadPDF() {
    if (!currentData) return;

    try {
        const res = await fetch("/download-pdf", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(currentData),
        });

        if (!res.ok) {
            showToast("PDF generation failed.", "error");
            return;
        }

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "book_summary_report.pdf";
        a.click();
        URL.revokeObjectURL(url);
        showToast("PDF downloaded!", "success");
    } catch {
        showToast("Download failed.", "error");
    }
}

// ----------------------------------------------------------
// Open Slides Window
// ----------------------------------------------------------
function openSlides() {
    if (!currentData || !currentData.key_points) {
        showToast("No key points to display.", "error");
        return;
    }
    // Store data for the popup to read
    localStorage.setItem("slidesData", JSON.stringify(currentData));

    const w = 900, h = 620;
    const left = (screen.width - w) / 2;
    const top = (screen.height - h) / 2;
    window.open(
        "/slides",
        "SlidesWindow",
        `width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );
}

// ----------------------------------------------------------
// Loading Overlay
// ----------------------------------------------------------
function showLoading(show) {
    const overlay = document.getElementById("loadingOverlay");
    if (show) {
        overlay.classList.add("active");
    } else {
        overlay.classList.remove("active");
    }
}

// ----------------------------------------------------------
// Toast Notifications
// ----------------------------------------------------------
function showToast(message, type = "success") {
    // Remove any existing toast
    const old = document.querySelector(".toast");
    if (old) old.remove();

    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
        toast.classList.add("show");
    });

    setTimeout(() => {
        toast.classList.remove("show");
        setTimeout(() => toast.remove(), 400);
    }, 3000);
}
