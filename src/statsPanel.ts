import * as vscode from 'vscode';
import { Database } from './database';

export class StatsPanel {
    public static currentPanel: StatsPanel | undefined;
    public static readonly viewType = 'codeMemorizerStats';

    private readonly _panel: vscode.WebviewPanel;
    private readonly _disposables: vscode.Disposable[] = [];

    public static createOrShow(extensionUri: vscode.Uri, db: Database, repoId?: number) {
        const column = vscode.window.activeTextEditor
            ? vscode.window.activeTextEditor.viewColumn
            : undefined;

        if (StatsPanel.currentPanel) {
            StatsPanel.currentPanel._panel.reveal(column);
            return;
        }

        const panel = vscode.window.createWebviewPanel(
            StatsPanel.viewType,
            'Code Memorizer - Statistics',
            column || vscode.ViewColumn.One,
            {
                enableScripts: true,
                retainContextWhenHidden: true
            }
        );

        StatsPanel.currentPanel = new StatsPanel(panel, extensionUri, db, repoId);
    }

    private constructor(
        panel: vscode.WebviewPanel,
        extensionUri: vscode.Uri,
        private db: Database,
        private repoId?: number
    ) {
        this._panel = panel;
        this._update();

        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
    }

    private async _update() {
        const stats = await this.db.getStats(this.repoId);
        const repos = await this.db.listRepositories();
        
        this._panel.webview.html = this._getHtml(stats, repos);
    }

    private _getHtml(stats: any, repos: any[]): string {
        const repoName = this.repoId 
            ? repos.find(r => r.id === this.repoId)?.name || 'Unknown'
            : 'All Repositories';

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
                        max-width: 800px;
                        margin: 0 auto;
                    }
                    h1 {
                        font-size: 24px;
                        margin-bottom: 5px;
                    }
                    .subtitle {
                        color: var(--vscode-descriptionForeground);
                        margin-bottom: 30px;
                    }
                    .stats-grid {
                        display: grid;
                        grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
                        gap: 20px;
                        margin-bottom: 30px;
                    }
                    .stat-card {
                        background: var(--vscode-textBlockQuote-background);
                        border-radius: 8px;
                        padding: 20px;
                        text-align: center;
                    }
                    .stat-value {
                        font-size: 36px;
                        font-weight: bold;
                        color: var(--vscode-textLink-foreground);
                    }
                    .stat-label {
                        font-size: 14px;
                        color: var(--vscode-descriptionForeground);
                        margin-top: 8px;
                    }
                    .repos-section {
                        margin-top: 30px;
                    }
                    .repos-section h2 {
                        font-size: 18px;
                        margin-bottom: 15px;
                    }
                    .repo-list {
                        display: flex;
                        flex-direction: column;
                        gap: 10px;
                    }
                    .repo-item {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        padding: 12px 15px;
                        background: var(--vscode-textCodeBlock-background);
                        border-radius: 6px;
                    }
                    .repo-name {
                        font-weight: 500;
                    }
                    .repo-meta {
                        color: var(--vscode-descriptionForeground);
                        font-size: 13px;
                    }
                </style>
            </head>
            <body>
                <h1>Statistics</h1>
                <div class="subtitle">${repoName}</div>

                <div class="stats-grid">
                    <div class="stat-card">
                        <div class="stat-value">${stats.totalChunks}</div>
                        <div class="stat-label">Total Chunks</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-value">${stats.reviewsToday}</div>
                        <div class="stat-label">Reviews Today</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-value" style="color: ${stats.dueForReview > 0 ? 'var(--vscode-errorForeground)' : 'inherit'}">
                            ${stats.dueForReview}
                        </div>
                        <div class="stat-label">Due for Review</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-value">${stats.averageAccuracy}%</div>
                        <div class="stat-label">Avg Accuracy</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-value">${stats.averageWpm}</div>
                        <div class="stat-label">Avg WPM</div>
                    </div>
                </div>

                <div class="repos-section">
                    <h2>Repositories</h2>
                    <div class="repo-list">
                        ${repos.map(repo => `
                            <div class="repo-item">
                                <div>
                                    <div class="repo-name">${repo.name}</div>
                                    <div class="repo-meta">${repo.language} • ${repo.chunkCount} chunks</div>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </body>
            </html>
        `;
    }

    dispose() {
        StatsPanel.currentPanel = undefined;
        this._panel.dispose();
        while (this._disposables.length) {
            const x = this._disposables.pop();
            if (x) {
                x.dispose();
            }
        }
    }
}
