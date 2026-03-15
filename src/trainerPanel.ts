import * as vscode from 'vscode';
import { Database, ChunkWithReview } from './database';
import { calculateSM2, qualityFromAccuracy } from './sm2';

export class TrainerPanel {
    public static currentPanel: TrainerPanel | undefined;
    public static readonly viewType = 'codeMemorizerTrainer';

    private readonly _panel: vscode.WebviewPanel;
    private readonly _extensionUri: vscode.Uri;
    private readonly _db: Database;
    private _chunks: ChunkWithReview[] = [];
    private _currentIndex = 0;
    private _disposables: vscode.Disposable[] = [];
    private _startTime = 0;
    private _currentDocument: vscode.TextDocument | undefined;
    private _currentEditor: vscode.TextEditor | undefined;
    private _hintLevel = 0;
    private _originalContent = '';

    public static createOrShow(extensionUri: vscode.Uri, db: Database, repoId?: number) {
        const column = vscode.ViewColumn.Two;

        if (TrainerPanel.currentPanel) {
            TrainerPanel.currentPanel._panel.reveal(column);
            return;
        }

        const panel = vscode.window.createWebviewPanel(
            TrainerPanel.viewType,
            'Code Memorizer - Training',
            column,
            {
                enableScripts: true,
                retainContextWhenHidden: true,
                localResourceRoots: [extensionUri]
            }
        );

        TrainerPanel.currentPanel = new TrainerPanel(panel, extensionUri, db, repoId);
    }

    private constructor(
        panel: vscode.WebviewPanel,
        extensionUri: vscode.Uri,
        db: Database,
        private repoId?: number
    ) {
        this._panel = panel;
        this._extensionUri = extensionUri;
        this._db = db;

        this._loadChunks();

        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
        this._panel.webview.onDidReceiveMessage(
            message => this._handleMessage(message),
            null,
            this._disposables
        );
    }

    private async _loadChunks() {
        this._chunks = await this._db.getChunksForReview(this.repoId, 20);
        this._currentIndex = 0;
        
        if (this._chunks.length === 0) {
            this._panel.webview.html = this._getNoChunksHtml();
        } else {
            this._showCurrentChunk();
        }
    }

    private async _showCurrentChunk() {
        if (this._currentIndex >= this._chunks.length) {
            this._showSessionComplete();
            return;
        }

        const chunk = this._chunks[this._currentIndex];
        this._startTime = Date.now();
        this._hintLevel = 0;
        this._originalContent = chunk.content;

        // Close previous editor if exists
        if (this._currentDocument) {
            await vscode.window.showTextDocument(this._currentDocument);
            await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
        }

        // Create new untitled document with hint
        const hint = this._generateHint(chunk.content, 0);
        this._currentDocument = await vscode.workspace.openTextDocument({
            language: chunk.language,
            content: hint
        });

        this._currentEditor = await vscode.window.showTextDocument(this._currentDocument, {
            viewColumn: vscode.ViewColumn.One,
            preview: false
        });

        // Update webview UI
        this._panel.webview.html = this._getControlPanelHtml(chunk);
    }

    private _generateHint(code: string, level: number): string {
        const lines = code.split('\n');
        
        switch (level) {
            case 0: // Signature only - hide everything
                return lines.map(line => {
                    const indent = line.match(/^(\s*)/)?.[0] || '';
                    return indent + '____';
                }).join('\n');
            
            case 1: // Types revealed - keep keywords, hide identifiers
                return code.replace(/\b[a-zA-Z_]\w*\b/g, (match) => {
                    const keywords = ['def', 'class', 'if', 'else', 'elif', 'for', 'while', 'return', 'import', 'from', 'async', 'await', 'try', 'except', 'finally', 'with', 'as', 'pass', 'continue', 'break', 'lambda', 'yield', 'raise', 'assert', 'del', 'global', 'nonlocal', 'in', 'is', 'not', 'and', 'or', 'True', 'False', 'None', 'int', 'str', 'bool', 'float', 'list', 'dict', 'set', 'tuple'];
                    const tsKeywords = ['function', 'const', 'let', 'var', 'interface', 'type', 'export', 'default', 'async', 'await', 'return', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue', 'try', 'catch', 'finally', 'throw', 'new', 'this', 'class', 'extends', 'implements', 'import', 'from', 'as', 'typeof', 'instanceof', 'void', 'null', 'undefined', 'true', 'false', 'number', 'string', 'boolean', 'any', 'unknown', 'never'];
                    const allKeywords = [...keywords, ...tsKeywords];
                    return allKeywords.includes(match) ? match : '____';
                });
            
            case 2: // Keywords revealed - show control flow
                return code.replace(/\b[a-zA-Z_]\w*\b(?=\s*[=\(\[])/g, '____');
            
            case 3: // Full code
            default:
                return code;
        }
    }

    private _getHintLabel(level: number): string {
        const labels = ['Signature Only', 'Types/Keywords', 'Structure', 'Full Code'];
        return labels[level] || 'Unknown';
    }

    private async _handleMessage(message: any) {
        switch (message.command) {
            case 'submit':
                await this._handleSubmit();
                break;
            case 'skip':
                await this._nextChunk();
                break;
            case 'close':
                this.dispose();
                break;
            case 'revealHint':
                this._hintLevel = Math.min(this._hintLevel + 1, 3);
                await this._updateHint();
                break;
            case 'resetEditor':
                await this._resetEditor();
                break;
        }
    }

    private async _updateHint() {
        if (!this._currentEditor || !this._currentDocument) return;
        
        const chunk = this._chunks[this._currentIndex];
        const newHint = this._generateHint(chunk.content, this._hintLevel);
        
        const fullRange = new vscode.Range(
            this._currentDocument.positionAt(0),
            this._currentDocument.positionAt(this._currentDocument.getText().length)
        );
        
        await this._currentEditor.edit(editBuilder => {
            editBuilder.replace(fullRange, newHint);
        });

        // Update UI
        this._panel.webview.postMessage({ 
            command: 'updateHint', 
            level: this._hintLevel,
            label: this._getHintLabel(this._hintLevel)
        });
    }

    private async _resetEditor() {
        if (!this._currentEditor || !this._currentDocument) return;
        
        const chunk = this._chunks[this._currentIndex];
        const hint = this._generateHint(chunk.content, this._hintLevel);
        
        const fullRange = new vscode.Range(
            this._currentDocument.positionAt(0),
            this._currentDocument.positionAt(this._currentDocument.getText().length)
        );
        
        await this._currentEditor.edit(editBuilder => {
            editBuilder.replace(fullRange, hint);
        });
    }

    private async _handleSubmit() {
        if (!this._currentDocument) return;

        const chunk = this._chunks[this._currentIndex];
        const typed = this._currentDocument.getText();
        const duration = (Date.now() - this._startTime) / 1000;
        
        // Calculate accuracy
        const accuracy = this._calculateAccuracy(chunk.content.trim(), typed.trim());
        const wpm = this._calculateWPM(typed.length, duration);
        const quality = qualityFromAccuracy(accuracy);

        // Update SM-2
        const result = calculateSM2(
            quality,
            chunk.repetitions,
            chunk.easeFactor,
            chunk.interval
        );

        // Save review
        await this._db.addReview({
            chunkId: chunk.id,
            date: new Date(),
            accuracy,
            wpm,
            nextReviewDate: result.nextReviewDate,
            interval: result.interval,
            easeFactor: result.easeFactor,
            repetitions: result.repetitions
        });

        // Show results
        this._panel.webview.html = this._getResultHtml(chunk, typed, accuracy, wpm, quality);
    }

    private async _nextChunk() {
        this._currentIndex++;
        await this._showCurrentChunk();
    }

    private _calculateAccuracy(original: string, typed: string): number {
        const distance = this._levenshteinDistance(original, typed);
        const maxLen = Math.max(original.length, typed.length);
        return maxLen === 0 ? 100 : Math.round(((maxLen - distance) / maxLen) * 100);
    }

    private _levenshteinDistance(s1: string, s2: string): number {
        if (s1.length > s2.length) {
            return this._levenshteinDistance(s2, s1);
        }

        const m = s1.length;
        const n = s2.length;
        
        if (m === 0) {return n;}
        if (n === 0) {return m;}

        let prevRow = new Array(m + 1);
        let currRow = new Array(m + 1);

        for (let i = 0; i <= m; i++) {
            prevRow[i] = i;
        }

        for (let j = 1; j <= n; j++) {
            currRow[0] = j;
            for (let i = 1; i <= m; i++) {
                const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
                currRow[i] = Math.min(
                    prevRow[i] + 1,
                    currRow[i - 1] + 1,
                    prevRow[i - 1] + cost
                );
            }
            [prevRow, currRow] = [currRow, prevRow];
        }

        return prevRow[m];
    }

    private _calculateWPM(charCount: number, durationSeconds: number): number {
        const words = charCount / 5;
        const minutes = durationSeconds / 60;
        return minutes > 0 ? Math.round(words / minutes * 10) / 10 : 0;
    }

    private _getNoChunksHtml(): string {
        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body {
                        font-family: var(--vscode-font-family);
                        background: var(--vscode-editor-background);
                        color: var(--vscode-editor-foreground);
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        height: 100vh;
                        margin: 0;
                        text-align: center;
                    }
                    .icon { font-size: 64px; margin-bottom: 20px; }
                    h1 { font-size: 24px; margin-bottom: 10px; }
                    p { color: var(--vscode-descriptionForeground); }
                </style>
            </head>
            <body>
                <div class="icon">🎉</div>
                <h1>All Caught Up!</h1>
                <p>No chunks due for review. Great job!</p>
            </body>
            </html>
        `;
    }

    private _getControlPanelHtml(chunk: ChunkWithReview): string {
        const totalChunks = this._chunks.length;
        const currentChunk = this._currentIndex + 1;
        const remaining = totalChunks - this._currentIndex;

        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body {
                        font-family: var(--vscode-font-family);
                        background: var(--vscode-editor-background);
                        color: var(--vscode-editor-foreground);
                        padding: 20px;
                    }
                    .header {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        margin-bottom: 20px;
                        padding-bottom: 15px;
                        border-bottom: 1px solid var(--vscode-panel-border);
                    }
                    .progress {
                        font-size: 14px;
                        color: var(--vscode-descriptionForeground);
                    }
                    .file-info {
                        background: var(--vscode-textBlockQuote-background);
                        padding: 15px;
                        border-radius: 6px;
                        margin-bottom: 20px;
                    }
                    .file-path {
                        font-family: monospace;
                        color: var(--vscode-textLink-foreground);
                        font-size: 12px;
                        margin-bottom: 5px;
                    }
                    .function-name {
                        font-weight: bold;
                        font-size: 18px;
                        margin-bottom: 5px;
                    }
                    .meta {
                        color: var(--vscode-descriptionForeground);
                        font-size: 12px;
                    }
                    .hint-section {
                        margin: 20px 0;
                    }
                    .hint-label {
                        font-size: 12px;
                        color: var(--vscode-descriptionForeground);
                        margin-bottom: 8px;
                        text-transform: uppercase;
                    }
                    .hint-level {
                        display: inline-block;
                        padding: 6px 12px;
                        background: var(--vscode-badge-background);
                        color: var(--vscode-badge-foreground);
                        border-radius: 4px;
                        font-size: 13px;
                        margin-bottom: 10px;
                    }
                    .btn {
                        background: var(--vscode-button-background);
                        color: var(--vscode-button-foreground);
                        border: none;
                        padding: 10px 20px;
                        border-radius: 4px;
                        cursor: pointer;
                        font-size: 13px;
                        margin-right: 10px;
                        margin-bottom: 10px;
                    }
                    .btn:hover {
                        background: var(--vscode-button-hoverBackground);
                    }
                    .btn-secondary {
                        background: var(--vscode-button-secondaryBackground);
                        color: var(--vscode-button-secondaryForeground);
                    }
                    .btn-secondary:hover {
                        background: var(--vscode-button-secondaryHoverBackground);
                    }
                    .instructions {
                        margin-top: 30px;
                        padding: 15px;
                        background: var(--vscode-textCodeBlock-background);
                        border-radius: 6px;
                        font-size: 13px;
                        line-height: 1.6;
                    }
                    .instructions h3 {
                        margin-top: 0;
                        font-size: 14px;
                    }
                    .instructions ul {
                        margin: 10px 0;
                        padding-left: 20px;
                    }
                    .instructions li {
                        margin: 5px 0;
                    }
                    .keyboard {
                        font-family: monospace;
                        background: var(--vscode-textBlockQuote-background);
                        padding: 2px 6px;
                        border-radius: 3px;
                    }
                </style>
            </head>
            <body>
                <div class="header">
                    <div>
                        <div class="progress">Chunk ${currentChunk} / ${totalChunks}</div>
                    </div>
                    <div class="progress">${remaining} remaining</div>
                </div>

                <div class="file-info">
                    <div class="file-path">${chunk.filePath}</div>
                    <div class="function-name">${chunk.functionName}</div>
                    <div class="meta">Language: ${chunk.language} | Difficulty: ${'⭐'.repeat(chunk.difficulty)}</div>
                </div>

                <div class="hint-section">
                    <div class="hint-label">Current Hint Level</div>
                    <div class="hint-level" id="hintLevel">${this._getHintLabel(this._hintLevel)}</div>
                    <div>
                        <button class="btn btn-secondary" onclick="revealHint()">Show Hint (Ctrl+H)</button>
                        <button class="btn btn-secondary" onclick="resetEditor()">Reset Editor</button>
                    </div>
                </div>

                <div>
                    <button class="btn" onclick="submit()">Submit Answer</button>
                    <button class="btn btn-secondary" onclick="skip()">Skip</button>
                </div>

                <div class="instructions">
                    <h3>💡 How to Train</h3>
                    <ul>
                        <li>Type the code in the editor on the left (it has full IDE support!)</li>
                        <li>Use <span class="keyboard">Ctrl+H</span> or "Show Hint" to reveal more</li>
                        <li>Click "Submit Answer" when done</li>
                        <li>Your accuracy and WPM will be calculated</li>
                    </ul>
                </div>

                <script>
                    const vscode = acquireVsCodeApi();
                    
                    window.addEventListener('message', event => {
                        const message = event.data;
                        if (message.command === 'updateHint') {
                            document.getElementById('hintLevel').textContent = message.label;
                        }
                    });

                    function submit() {
                        vscode.postMessage({ command: 'submit' });
                    }

                    function skip() {
                        vscode.postMessage({ command: 'skip' });
                    }

                    function revealHint() {
                        vscode.postMessage({ command: 'revealHint' });
                    }

                    function resetEditor() {
                        vscode.postMessage({ command: 'resetEditor' });
                    }
                </script>
            </body>
            </html>
        `;
    }

    private _getResultHtml(chunk: ChunkWithReview, typed: string, accuracy: number, wpm: number, quality: number): string {
        const qualityLabels = ['Blackout', 'Very Hard', 'Hard', 'Okay', 'Good', 'Perfect!'];
        const qualityColors = ['#f44336', '#ff9800', '#ff9800', '#ffc107', '#4caf50', '#4caf50'];
        const qualityEmoji = ['💀', '😰', '😓', '😐', '🙂', '🌟'];

        const diffHtml = this._generateDiffHtml(chunk.content, typed);

        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body {
                        font-family: var(--vscode-font-family);
                        background: var(--vscode-editor-background);
                        color: var(--vscode-editor-foreground);
                        padding: 20px;
                    }
                    .result-header {
                        text-align: center;
                        padding: 30px;
                        background: var(--vscode-textBlockQuote-background);
                        border-radius: 8px;
                        margin-bottom: 20px;
                    }
                    .emoji { font-size: 48px; margin-bottom: 10px; }
                    .accuracy {
                        font-size: 48px;
                        font-weight: bold;
                        color: ${qualityColors[quality]};
                    }
                    .quality {
                        font-size: 18px;
                        margin-top: 10px;
                        color: var(--vscode-descriptionForeground);
                    }
                    .stats {
                        display: grid;
                        grid-template-columns: repeat(3, 1fr);
                        gap: 15px;
                        margin: 20px 0;
                    }
                    .stat-box {
                        background: var(--vscode-textCodeBlock-background);
                        padding: 15px;
                        border-radius: 6px;
                        text-align: center;
                    }
                    .stat-value {
                        font-size: 24px;
                        font-weight: bold;
                    }
                    .stat-label {
                        font-size: 12px;
                        color: var(--vscode-descriptionForeground);
                        margin-top: 5px;
                    }
                    .section {
                        margin: 20px 0;
                    }
                    .section-title {
                        font-size: 14px;
                        font-weight: bold;
                        margin-bottom: 10px;
                        color: var(--vscode-descriptionForeground);
                        text-transform: uppercase;
                    }
                    .code-block {
                        background: var(--vscode-textCodeBlock-background);
                        border: 1px solid var(--vscode-panel-border);
                        border-radius: 6px;
                        padding: 15px;
                        font-family: 'Fira Code', 'Consolas', monospace;
                        font-size: 13px;
                        line-height: 1.5;
                        overflow-x: auto;
                        white-space: pre;
                    }
                    .correct { color: var(--vscode-gitDecoration-addedResourceForeground); }
                    .incorrect { 
                        color: var(--vscode-gitDecoration-deletedResourceForeground);
                        text-decoration: line-through;
                        background: rgba(244, 67, 54, 0.1);
                    }
                    .missing {
                        color: var(--vscode-gitDecoration-untrackedResourceForeground);
                        background: rgba(255, 193, 7, 0.1);
                    }
                    .actions {
                        display: flex;
                        gap: 10px;
                        justify-content: center;
                        margin-top: 30px;
                    }
                    .btn {
                        padding: 12px 30px;
                        border: none;
                        border-radius: 6px;
                        cursor: pointer;
                        font-size: 14px;
                        font-weight: 500;
                    }
                    .btn-primary {
                        background: var(--vscode-button-background);
                        color: var(--vscode-button-foreground);
                    }
                    .btn-secondary {
                        background: var(--vscode-button-secondaryBackground);
                        color: var(--vscode-button-secondaryForeground);
                    }
                </style>
            </head>
            <body>
                <div class="result-header">
                    <div class="emoji">${qualityEmoji[quality]}</div>
                    <div class="accuracy">${accuracy}%</div>
                    <div class="quality">${qualityLabels[quality]} (${quality}/5)</div>
                </div>

                <div class="stats">
                    <div class="stat-box">
                        <div class="stat-value">${wpm}</div>
                        <div class="stat-label">WPM</div>
                    </div>
                    <div class="stat-box">
                        <div class="stat-value">${this._hintLevel}</div>
                        <div class="stat-label">Hints Used</div>
                    </div>
                    <div class="stat-box">
                        <div class="stat-value">${chunk.interval}d</div>
                        <div class="stat-label">Next Review</div>
                    </div>
                </div>

                <div class="section">
                    <div class="section-title">Original Code</div>
                    <div class="code-block">${this._escapeHtml(chunk.content)}</div>
                </div>

                <div class="section">
                    <div class="section-title">Your Answer</div>
                    <div class="code-block">${diffHtml}</div>
                </div>

                <div class="actions">
                    <button class="btn btn-primary" onclick="next()">Next Chunk</button>
                </div>

                <script>
                    const vscode = acquireVsCodeApi();
                    function next() {
                        vscode.postMessage({ command: 'skip' });
                    }
                </script>
            </body>
            </html>
        `;
    }

    private _generateDiffHtml(original: string, typed: string): string {
        const origLines = original.split('\n');
        const typedLines = typed.split('\n');
        const maxLines = Math.max(origLines.length, typedLines.length);
        
        let html = '';
        for (let i = 0; i < maxLines; i++) {
            const orig = origLines[i] || '';
            const typed = typedLines[i] || '';
            
            if (orig === typed) {
                html += `<span class="correct">${this._escapeHtml(typed) || ' '}</span>\n`;
            } else if (typed === '') {
                html += `<span class="missing">${this._escapeHtml(orig)}</span>\n`;
            } else {
                html += `<span class="incorrect">${this._escapeHtml(typed)}</span>\n`;
            }
        }
        return html;
    }

    private _escapeHtml(text: string): string {
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    private _showSessionComplete(): void {
        this._panel.webview.html = `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body {
                        font-family: var(--vscode-font-family);
                        background: var(--vscode-editor-background);
                        color: var(--vscode-editor-foreground);
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        height: 100vh;
                        margin: 0;
                        text-align: center;
                    }
                    .icon { font-size: 72px; margin-bottom: 20px; }
                    h1 { font-size: 28px; margin-bottom: 10px; }
                    p { color: var(--vscode-descriptionForeground); font-size: 16px; }
                    .btn {
                        margin-top: 30px;
                        padding: 12px 30px;
                        background: var(--vscode-button-background);
                        color: var(--vscode-button-foreground);
                        border: none;
                        border-radius: 6px;
                        cursor: pointer;
                        font-size: 14px;
                    }
                </style>
            </head>
            <body>
                <div class="icon">🎉</div>
                <h1>Training Session Complete!</h1>
                <p>You reviewed ${this._chunks.length} code chunks.</p>
                <button class="btn" onclick="closePanel()">Close</button>

                <script>
                    const vscode = acquireVsCodeApi();
                    function closePanel() {
                        vscode.postMessage({ command: 'close' });
                    }
                </script>
            </body>
            </html>
        `;
    }

    dispose() {
        TrainerPanel.currentPanel = undefined;
        this._panel.dispose();
        
        // Close the editor if open
        if (this._currentDocument) {
            vscode.window.showTextDocument(this._currentDocument).then(() => {
                vscode.commands.executeCommand('workbench.action.closeActiveEditor');
            });
        }
        
        while (this._disposables.length) {
            const x = this._disposables.pop();
            if (x) {
                x.dispose();
            }
        }
    }
}
