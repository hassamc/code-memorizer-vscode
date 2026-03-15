import * as vscode from 'vscode';
import { CodeMemorizerProvider } from './codeMemorizerProvider';
import { TrainerPanel } from './trainerPanel';
import { StatsPanel } from './statsPanel';
import { Database } from './database';
import { RepoTreeProvider, StatsTreeProvider, DueTreeProvider } from './treeProviders';

let db: Database | null = null;

export function activate(context: vscode.ExtensionContext) {
    console.log('Code Memorizer extension is now active');

    try {
        db = new Database(context.globalStorageUri.fsPath);
        const provider = new CodeMemorizerProvider(context.extensionUri, db);
        const repoProvider = new RepoTreeProvider(db);
        const statsProvider = new StatsTreeProvider(db);
        const dueProvider = new DueTreeProvider(db);

        // Register tree data providers
        vscode.window.registerTreeDataProvider('codeMemorizer.repos', repoProvider);
        vscode.window.registerTreeDataProvider('codeMemorizer.stats', statsProvider);
        vscode.window.registerTreeDataProvider('codeMemorizer.due', dueProvider);

        // Register commands
        context.subscriptions.push(
            vscode.commands.registerCommand('codeMemorizer.ingest', async () => {
                try {
                    const source = await vscode.window.showInputBox({
                        prompt: 'Enter GitHub URL or local path',
                        placeHolder: 'https://github.com/user/repo or /path/to/repo'
                    });

                    if (source) {
                        await provider.ingestRepository(source);
                        repoProvider.refresh();
                        statsProvider.refresh();
                        dueProvider.refresh();
                    }
                } catch (error) {
                    vscode.window.showErrorMessage(`Error during ingest: ${error}`);
                }
            })
        );

        context.subscriptions.push(
            vscode.commands.registerCommand('codeMemorizer.train', async (repoId?: number) => {
                try {
                    TrainerPanel.createOrShow(context.extensionUri, db!, repoId);
                } catch (error) {
                    vscode.window.showErrorMessage(`Error starting training: ${error}`);
                }
            })
        );

        context.subscriptions.push(
            vscode.commands.registerCommand('codeMemorizer.stats', async () => {
                try {
                    StatsPanel.createOrShow(context.extensionUri, db!);
                } catch (error) {
                    vscode.window.showErrorMessage(`Error showing stats: ${error}`);
                }
            })
        );

        context.subscriptions.push(
            vscode.commands.registerCommand('codeMemorizer.listRepos', async () => {
                try {
                    const repos = await db!.listRepositories();
                    if (repos.length === 0) {
                        vscode.window.showInformationMessage('No repositories ingested yet. Use "Ingest Repository" to add one.');
                        return;
                    }

                    const items = repos.map(repo => ({
                        label: repo.name,
                        description: `${repo.language} • ${repo.chunkCount} chunks`,
                        detail: repo.url || repo.path,
                        id: repo.id
                    }));

                    const selected = await vscode.window.showQuickPick(items, {
                        placeHolder: 'Select a repository'
                    });

                    if (selected) {
                        const action = await vscode.window.showQuickPick([
                            { label: '$(play) Train', action: 'train' },
                            { label: '$(graph) View Stats', action: 'stats' },
                            { label: '$(trash) Delete', action: 'delete' }
                        ], { placeHolder: 'Choose action' });

                        if (action?.action === 'train') {
                            vscode.commands.executeCommand('codeMemorizer.train', selected.id);
                        } else if (action?.action === 'stats') {
                            StatsPanel.createOrShow(context.extensionUri, db!, selected.id);
                        } else if (action?.action === 'delete') {
                            const confirm = await vscode.window.showWarningMessage(
                                `Delete repository "${selected.label}" and all its data?`,
                                'Delete', 'Cancel'
                            );
                            if (confirm === 'Delete') {
                                await db!.deleteRepository(selected.id);
                                repoProvider.refresh();
                                statsProvider.refresh();
                                dueProvider.refresh();
                            }
                        }
                    }
                } catch (error) {
                    vscode.window.showErrorMessage(`Error listing repos: ${error}`);
                }
            })
        );

        context.subscriptions.push(
            vscode.commands.registerCommand('codeMemorizer.openPanel', () => {
                try {
                    TrainerPanel.createOrShow(context.extensionUri, db!);
                } catch (error) {
                    vscode.window.showErrorMessage(`Error opening panel: ${error}`);
                }
            })
        );

        // Refresh views periodically
        const intervalId = setInterval(() => {
            try {
                repoProvider.refresh();
                statsProvider.refresh();
                dueProvider.refresh();
            } catch (error) {
                console.error('Error refreshing views:', error);
            }
        }, 60000);

        context.subscriptions.push({
            dispose: () => clearInterval(intervalId)
        });

        vscode.window.showInformationMessage('Code Memorizer extension activated!');
    } catch (error) {
        vscode.window.showErrorMessage(`Code Memorizer failed to activate: ${error}`);
        console.error('Activation error:', error);
    }
}

export function deactivate() {
    if (db) {
        db.close();
    }
}
