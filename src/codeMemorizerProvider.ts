import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { exec } from 'child_process';
import { promisify } from 'util';
import { Database } from './database';
import { Parser } from './parser';

const execAsync = promisify(exec);

export class CodeMemorizerProvider {
    constructor(
        private extensionUri: vscode.Uri,
        private db: Database
    ) {}

    async ingestRepository(source: string): Promise<void> {
        const isGitHubUrl = source.includes('github.com');
        let repoPath: string;
        let isTemp = false;
        let repoName: string;

        try {
            if (isGitHubUrl) {
                // Clone from GitHub
                repoName = path.basename(source, '.git');
                const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), `cm-${repoName}-`));
                repoPath = tempDir;
                isTemp = true;

                await vscode.window.withProgress({
                    location: vscode.ProgressLocation.Notification,
                    title: `Cloning ${repoName}...`,
                    cancellable: false
                }, async () => {
                    await execAsync(`git clone --depth 1 ${source} "${repoPath}"`);
                });
            } else {
                // Local path
                repoPath = path.resolve(source);
                if (!fs.existsSync(repoPath)) {
                    vscode.window.showErrorMessage(`Path not found: ${repoPath}`);
                    return;
                }
                repoName = path.basename(repoPath);
            }

            // Detect language
            const detectedLanguage = this.detectLanguage(repoPath);
            console.log(`Detected language: ${detectedLanguage}`);
            console.log(`Extension counts:`, this.getExtensionCounts(repoPath));

            // Allow user to override language
            const languageOptions = ['python', 'typescript', 'javascript', 'rust', 'go'];
            const selectedLanguage = await vscode.window.showQuickPick(
                languageOptions.map(lang => ({
                    label: lang,
                    description: lang === detectedLanguage ? 'auto-detected' : ''
                })),
                {
                    placeHolder: `Select language (detected: ${detectedLanguage})`,
                    canPickMany: false
                }
            );

            const language = selectedLanguage?.label || detectedLanguage;
            console.log(`Using language: ${language}`);

            // Add to database
            const repoId = await this.db.addRepository(
                repoName,
                isGitHubUrl ? source : null,
                repoPath,
                language
            );

            // Parse and extract chunks
            await vscode.window.withProgress({
                location: vscode.ProgressLocation.Notification,
                title: `Analyzing ${repoName}...`,
                cancellable: false
            }, async (progress) => {
                const parser = new Parser(repoPath, language);
                const chunks = await parser.extractChunks(progress);

                console.log(`Extracted ${chunks.length} chunks`);

                if (chunks.length === 0) {
                    vscode.window.showWarningMessage(
                        `No code chunks found in ${repoName}. Make sure this is a ${language} repository.`
                    );
                } else {
                    for (const chunk of chunks) {
                        await this.db.addCodeChunk({
                            repoId,
                            filePath: chunk.filePath,
                            functionName: chunk.name,
                            content: chunk.content,
                            signature: chunk.signature,
                            language: chunk.language,
                            difficulty: chunk.difficulty
                        });
                    }

                    vscode.window.showInformationMessage(
                        `✓ Ingested ${chunks.length} code chunks from ${repoName}`
                    );
                }
            });

            // Cleanup temp directory
            if (isTemp) {
                fs.rmSync(repoPath, { recursive: true, force: true });
            }

            // Offer to start training
            const action = await vscode.window.showInformationMessage(
                `Repository "${repoName}" ingested successfully!`,
                'Start Training',
                'View Stats'
            );

            if (action === 'Start Training') {
                vscode.commands.executeCommand('codeMemorizer.train', repoId);
            } else if (action === 'View Stats') {
                vscode.commands.executeCommand('codeMemorizer.stats');
            }

        } catch (error) {
            vscode.window.showErrorMessage(`Error ingesting repository: ${error}`);
            console.error('Ingest error:', error);
        }
    }

    private getExtensionCounts(directory: string): { [key: string]: number } {
        const extensions: { [key: string]: number } = {};

        const countExtensions = (dir: string) => {
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            
            for (const entry of entries) {
                if (entry.isDirectory()) {
                    if (!entry.name.startsWith('.') && 
                        !['node_modules', '__pycache__', 'vendor', 'dist', 'build'].includes(entry.name)) {
                        try {
                            countExtensions(path.join(dir, entry.name));
                        } catch {
                            // Ignore subdirectory access errors
                        }
                    }
                } else {
                    const ext = path.extname(entry.name);
                    // Skip .d.ts files (TypeScript definitions) as they don't represent actual source
                    if (entry.name.endsWith('.d.ts')) {
                        continue;
                    }
                    if (['.py', '.js', '.ts', '.tsx', '.rs', '.go'].includes(ext)) {
                        extensions[ext] = (extensions[ext] || 0) + 1;
                    }
                }
            }
        };

        try {
            countExtensions(directory);
        } catch {
            // Ignore directory access errors
        }

        return extensions;
    }

    private detectLanguage(directory: string): string {
        const extensions = this.getExtensionCounts(directory);

        if (Object.keys(extensions).length === 0) {
            return 'unknown';
        }

        // Log counts for debugging
        console.log('Extension counts:', extensions);

        const primaryExt = Object.entries(extensions)
            .sort((a, b) => b[1] - a[1])[0][0];

        const langMap: { [key: string]: string } = {
            '.py': 'python',
            '.js': 'javascript',
            '.ts': 'typescript',
            '.tsx': 'typescript',
            '.rs': 'rust',
            '.go': 'go'
        };

        return langMap[primaryExt] || 'unknown';
    }
}
