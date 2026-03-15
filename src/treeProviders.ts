import * as vscode from 'vscode';
import { Database, Repository } from './database';

export class RepoTreeProvider implements vscode.TreeDataProvider<RepoItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<RepoItem | undefined | null | void> = new vscode.EventEmitter<RepoItem | undefined | null | void>();
    onDidChangeTreeData: vscode.Event<RepoItem | undefined | null | void> = this._onDidChangeTreeData.event;

    constructor(private db: Database) {}

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: RepoItem): vscode.TreeItem {
        return element;
    }

    async getChildren(element?: RepoItem): Promise<RepoItem[]> {
        if (element) {
            return [];
        }

        const repos = await this.db.listRepositories();
        return repos.map(repo => new RepoItem(repo));
    }
}

export class RepoItem extends vscode.TreeItem {
    constructor(public readonly repo: Repository) {
        super(repo.name, vscode.TreeItemCollapsibleState.None);
        
        this.description = `${repo.language} • ${repo.chunkCount} chunks`;
        this.tooltip = `${repo.name}\n${repo.url || repo.path}\nAdded: ${repo.createdAt.toLocaleDateString()}`;
        this.contextValue = 'repository';
        
        this.command = {
            command: 'codeMemorizer.train',
            title: 'Train',
            arguments: [repo.id]
        };

        // Set icon based on language
        const iconMap: { [key: string]: string } = {
            'python': 'file-code',
            'javascript': 'file-code',
            'typescript': 'file-code',
            'rust': 'file-code',
            'go': 'file-code'
        };
        this.iconPath = new vscode.ThemeIcon(iconMap[repo.language] || 'repo');
    }
}

export class StatsTreeProvider implements vscode.TreeDataProvider<vscode.TreeItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<vscode.TreeItem | undefined | null | void> = new vscode.EventEmitter<vscode.TreeItem | undefined | null | void>();
    onDidChangeTreeData: vscode.Event<vscode.TreeItem | undefined | null | void> = this._onDidChangeTreeData.event;

    constructor(private db: Database) {}

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
        return element;
    }

    async getChildren(): Promise<vscode.TreeItem[]> {
        const stats = await this.db.getStats();
        
        return [
            new StatItem('Total Chunks', stats.totalChunks.toString(), 'symbol-class'),
            new StatItem('Reviews Today', stats.reviewsToday.toString(), 'check'),
            new StatItem('Due for Review', stats.dueForReview.toString(), 'clock', 
                stats.dueForReview > 0 ? new vscode.ThemeColor('notificationsErrorIcon.foreground') : undefined),
            new StatItem('Avg Accuracy', `${stats.averageAccuracy}%`, 'star-full'),
            new StatItem('Avg Speed', `${stats.averageWpm} WPM`, 'dashboard')
        ];
    }
}

class StatItem extends vscode.TreeItem {
    constructor(label: string, value: string, icon: string, color?: vscode.ThemeColor) {
        super(label, vscode.TreeItemCollapsibleState.None);
        this.description = value;
        this.iconPath = color ? new vscode.ThemeIcon(icon, color) : new vscode.ThemeIcon(icon);
    }
}

export class DueTreeProvider implements vscode.TreeDataProvider<vscode.TreeItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<vscode.TreeItem | undefined | null | void> = new vscode.EventEmitter<vscode.TreeItem | undefined | null | void>();
    onDidChangeTreeData: vscode.Event<vscode.TreeItem | undefined | null | void> = this._onDidChangeTreeData.event;

    constructor(private db: Database) {}

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
        return element;
    }

    async getChildren(): Promise<vscode.TreeItem[]> {
        const chunks = await this.db.getChunksForReview(undefined, 10);
        
        if (chunks.length === 0) {
            const item = new vscode.TreeItem('No chunks due! Great job! 🎉');
            item.iconPath = new vscode.ThemeIcon('check');
            return [item];
        }

        return chunks.map(chunk => {
            const item = new vscode.TreeItem(
                chunk.functionName,
                vscode.TreeItemCollapsibleState.None
            );
            item.description = chunk.filePath.split('/').pop();
            item.tooltip = `${chunk.filePath}\nDifficulty: ${'⭐'.repeat(chunk.difficulty)}`;
            item.iconPath = new vscode.ThemeIcon('edit');
            item.command = {
                command: 'codeMemorizer.train',
                title: 'Train',
                arguments: [chunk.repoId]
            };
            return item;
        });
    }
}
