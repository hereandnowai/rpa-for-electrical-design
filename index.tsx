/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { GoogleGenAI } from "@google/genai";

// --- DOM Element References ---
const specFileUpload = document.getElementById('spec-file-upload') as HTMLInputElement;
const fileNameDisplay = document.getElementById('file-name-display');
const templateSelect = document.getElementById('template-select') as HTMLSelectElement;
const taskBomCheckbox = document.getElementById('task-bom') as HTMLInputElement;
const taskDrawingCheckbox = document.getElementById('task-drawing') as HTMLInputElement;
const startAutomationBtn = document.getElementById('start-automation-btn') as HTMLButtonElement;
const progressLog = document.getElementById('progress-log');
const resultsPanel = document.getElementById('results-panel');
const bomOutput = document.getElementById('bom-output');
const downloadBomBtn = document.getElementById('download-bom-btn');
const downloadPdfBtn = document.getElementById('download-pdf-btn');
const downloadDwgBtn = document.getElementById('download-dwg-btn');
const spinner = document.getElementById('spinner');

let bomData: Record<string, any>[] = [];
let specFile: File | null = null;

// --- API Initialization ---
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

// --- Event Listeners ---
specFileUpload.addEventListener('change', () => {
    if (specFileUpload.files && specFileUpload.files.length > 0) {
        specFile = specFileUpload.files[0];
        fileNameDisplay.textContent = specFile.name;
        startAutomationBtn.disabled = false;
        startAutomationBtn.classList.add('enabled');
    }
});

startAutomationBtn.addEventListener('click', startAutomationProcess);
downloadBomBtn.addEventListener('click', () => downloadFile(bomToCsv(bomData), `${specFile.name.split('.')[0]}_BoM.csv`, 'text/csv'));
downloadPdfBtn.addEventListener('click', () => downloadFile('This is a simulated PDF file.', `${specFile.name.split('.')[0]}.pdf`, 'application/pdf'));
downloadDwgBtn.addEventListener('click', () => downloadFile('This is a simulated DWG file.', `${specFile.name.split('.')[0]}.dwg`, 'application/vnd.dwg'));


/**
 * Resets the UI to its initial state before starting a new automation process.
 */
function resetUI() {
    progressLog.textContent = '';
    resultsPanel.classList.add('hidden');
    bomOutput.innerHTML = '';
    bomData = [];
    startAutomationBtn.disabled = true;
    spinner.classList.remove('hidden');
}

/**
 * Constructs the prompt for the Gemini API based on user inputs.
 * @returns The system instruction and user prompt for the AI.
 */
function buildAIPrompt() {
    const selectedTemplate = templateSelect.value;
    const tasks = [];
    if (taskBomCheckbox.checked) tasks.push('Auto-Component Selection & BoM');
    if (taskDrawingCheckbox.checked) tasks.push('Auto-Drawing Generation');

    const systemInstruction = `You are an expert AI specializing in Electrical Design Automation. Your role is to act as a Robotic Process Automation (RPA) bot that automates component selection and drawing creation based on user inputs.
- You will be given a project specification filename, a drawing template, and a list of tasks.
- For each step of the process, output a short log message prefixed with [STATUS], [AI-TASK], [AI-ANALYSIS], [AI-ADVICE], or [SUCCESS]. Use natural language that is easy for non-technical users to understand.
- Simulate checking a component database and an ERP system for availability. If a component is unavailable, suggest a viable substitute and explain your reasoning.
- After logging all the steps, generate a Bill of Materials (BoM).
- CRITICAL: The final Bill of Materials must be a valid JSON array of objects, where each object has "id", "component", "quantity", and "status" properties. This JSON array must be enclosed in a single JSON code block.
- Example JSON: \`\`\`json\n[{"id": "CB-001", "component": "Circuit Breaker, 2P, 20A", "quantity": 3, "status": "Available"}]\n\`\`\`
- Do not output any text after the JSON code block.`;
    
    const userPrompt = `Project File: "${specFile?.name}", Drawing Template: "${selectedTemplate}", Tasks: [${tasks.join(', ')}]. Start the automation process.`;

    return { systemInstruction, userPrompt };
}

/**
 * Main function to start the automation process.
 */
async function startAutomationProcess() {
    if (!specFile) {
        alert('Please upload a project specification file first.');
        return;
    }
    resetUI();

    const { systemInstruction, userPrompt } = buildAIPrompt();
    let fullResponseText = '';
    
    try {
        const response = await ai.models.generateContentStream({
            model: "gemini-2.5-flash",
            contents: userPrompt,
            config: {
                systemInstruction: systemInstruction,
            }
        });

        for await (const chunk of response) {
            const chunkText = chunk.text;
            fullResponseText += chunkText;
            // Clean the raw text before displaying it in the log
            progressLog.textContent = fullResponseText.replace(/```json\n?([\s\S]*?)\n?```/, '');
            // Auto-scroll the log
            progressLog.scrollTop = progressLog.scrollHeight;
        }

        parseAndDisplayResults(fullResponseText);

    } catch (error) {
        console.error('Error during AI content generation:', error);
        progressLog.textContent += `\n\n[ERROR] An error occurred while communicating with the AI. Please check the console for details.`;
    } finally {
        spinner.classList.add('hidden');
        startAutomationBtn.disabled = false;
    }
}

/**
 * Parses the full response from the AI to extract the BoM JSON and render it.
 * @param {string} responseText - The complete text response from the AI.
 */
function parseAndDisplayResults(responseText: string) {
    const jsonBlockRegex = /```json\n([\s\S]*?)\n```/;
    const match = responseText.match(jsonBlockRegex);

    if (match && match[1]) {
        try {
            bomData = JSON.parse(match[1]);
            renderBomTable(bomData);
            resultsPanel.classList.remove('hidden');
            progressLog.textContent += `\n\n[SUCCESS] Automation complete. Results are ready below.`;
        } catch (e) {
            console.error("Failed to parse BoM JSON:", e);
            progressLog.textContent += "\n\n[ERROR] Failed to parse the Bill of Materials from the AI response.";
        }
    } else {
        progressLog.textContent += "\n\n[ERROR] Could not find a valid Bill of Materials in the AI response.";
    }
}

/**
 * Renders the Bill of Materials data into an HTML table.
 * @param {Record<string, any>[]} data - The array of BoM items.
 */
function renderBomTable(data: Record<string, any>[]) {
    const table = document.createElement('table');
    table.className = 'bom-table';

    // Create table header
    const thead = table.createTHead();
    const headerRow = thead.insertRow();
    const headers = ['ID', 'Component', 'Quantity', 'Status'];
    headers.forEach(headerText => {
        const th = document.createElement('th');
        th.textContent = headerText;
        headerRow.appendChild(th);
    });

    // Create table body
    const tbody = table.createTBody();
    data.forEach(item => {
        const row = tbody.insertRow();
        if (item.status && item.status.includes('Substituted')) {
            row.classList.add('substituted');
        }
        row.insertCell().textContent = item.id;
        row.insertCell().textContent = item.component;
        row.insertCell().textContent = item.quantity;
        const statusCell = row.insertCell();
        statusCell.textContent = item.status;
    });

    bomOutput.innerHTML = '';
    bomOutput.appendChild(table);
}

/**
 * Converts the BoM data array to a CSV formatted string.
 * @param {Record<string, any>[]} data - The array of BoM items.
 * @returns {string} A CSV formatted string.
 */
function bomToCsv(data: Record<string, any>[]): string {
    if (!data || data.length === 0) return '';
    const headers = Object.keys(data[0]);
    const csvRows = [
        headers.join(','), // header row
        ...data.map(row =>
            headers.map(fieldName =>
                JSON.stringify(row[fieldName], (_, value) => value === undefined ? '' : value)
            ).join(',')
        )
    ];
    return csvRows.join('\n');
}

/**
 * Creates and triggers a download for a file.
 * @param {string} content - The content of the file.
 * @param {string} fileName - The name of the file to be downloaded.
 * @param {string} mimeType - The MIME type of the file.
 */
function downloadFile(content: string, fileName: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
