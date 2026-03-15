import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

export interface CodeChunk {
    name: string;
    type: string;
    content: string;
    signature: string;
    language: string;
    difficulty: number;
    filePath: string;
}

export class Parser {
    constructor(
        private directory: string,
        private language: string
    ) {}

    async extractChunks(progress?: vscode.Progress<{ increment?: number; message?: string }>): Promise<CodeChunk[]> {
        const chunks: CodeChunk[] = [];
        const files = this.getSourceFiles();
        
        console.log(`Parser: Found ${files.length} ${this.language} files`);
        console.log(`Parser: Extensions: ${this.getExtensions().join(', ')}`);

        let processed = 0;
        for (const file of files) {
            try {
                console.log(`Parser: Processing ${file}`);
                const content = fs.readFileSync(file, 'utf-8');
                const fileChunks = this.parseFile(content, file);
                console.log(`Parser: Found ${fileChunks.length} chunks in ${path.basename(file)}`);
                chunks.push(...fileChunks);

                processed++;
                if (progress) {
                    progress.report({
                        increment: 100 / files.length,
                        message: `Processing ${path.basename(file)}...`
                    });
                }
            } catch (error) {
                console.error(`Error parsing ${file}:`, error);
            }
        }

        console.log(`Parser: Total chunks extracted: ${chunks.length}`);
        return chunks;
    }

    private getSourceFiles(): string[] {
        const files: string[] = [];
        const extensions = this.getExtensions();

        const traverse = (dir: string) => {
            const entries = fs.readdirSync(dir, { withFileTypes: true });

            for (const entry of entries) {
                const fullPath = path.join(dir, entry.name);

                if (entry.isDirectory()) {
                    if (!entry.name.startsWith('.') && 
                        !['node_modules', '__pycache__', 'vendor', 'dist', 'build'].includes(entry.name)) {
                        traverse(fullPath);
                    }
                } else if (extensions.includes(path.extname(entry.name))) {
                    files.push(fullPath);
                }
            }
        };

        traverse(this.directory);
        return files;
    }

    private getExtensions(): string[] {
        const map: { [key: string]: string[] } = {
            'python': ['.py'],
            'javascript': ['.js', '.jsx'],
            'typescript': ['.ts', '.tsx'],
            'rust': ['.rs'],
            'go': ['.go']
        };
        return map[this.language] || [];
    }

    private parseFile(content: string, filePath: string): CodeChunk[] {
        const chunks: CodeChunk[] = [];
        const lines = content.split('\n');

        if (this.language === 'python') {
            chunks.push(...this.parsePython(content, filePath));
        } else if (this.language === 'javascript' || this.language === 'typescript') {
            chunks.push(...this.parseJavaScript(content, filePath));
        } else if (this.language === 'rust') {
            chunks.push(...this.parseRust(content, filePath));
        } else if (this.language === 'go') {
            chunks.push(...this.parseGo(content, filePath));
        }

        return chunks;
    }

    private parsePython(content: string, filePath: string): CodeChunk[] {
        const chunks: CodeChunk[] = [];
        const lines = content.split('\n');
        let currentChunk: { name: string; start: number; decorator?: boolean } | null = null;

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const trimmed = line.trim();

            // Check for function or class definition
            const funcMatch = trimmed.match(/^(async\s+)?def\s+(\w+)\s*\(/);
            const classMatch = trimmed.match(/^class\s+(\w+)\s*[(:]/);

            if (funcMatch || classMatch) {
                // End previous chunk
                if (currentChunk) {
                    const chunkContent = lines.slice(currentChunk.start, i).join('\n');
                    chunks.push(this.createChunk(currentChunk.name, chunkContent, filePath, 'function'));
                }

                const name = funcMatch ? funcMatch[2] : classMatch![1];
                currentChunk = { name, start: i };
            }
        }

        // Don't forget the last chunk
        if (currentChunk) {
            const chunkContent = lines.slice(currentChunk.start).join('\n');
            chunks.push(this.createChunk(currentChunk.name, chunkContent, filePath, 'function'));
        }

        return chunks;
    }

    private parseJavaScript(content: string, filePath: string): CodeChunk[] {
        const chunks: CodeChunk[] = [];
        const lines = content.split('\n');
        
        // Simple regex-based extraction for JS/TS
        const funcRegex = /^(export\s+)?(async\s+)?function\s+(\w+)\s*\(/;
        const arrowRegex = /^(export\s+)?const\s+(\w+)\s*=\s*(async\s*)?\(/;
        const methodRegex = /^(async\s+)?(\w+)\s*\([^)]*\)\s*{/;

        let currentChunk: { name: string; start: number } | null = null;

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            
            const funcMatch = line.match(funcRegex);
            const arrowMatch = line.match(arrowRegex);
            const methodMatch = line.match(methodRegex);

            const match = funcMatch || arrowMatch || methodMatch;
            if (match) {
                if (currentChunk) {
                    const chunkContent = lines.slice(currentChunk.start, i).join('\n');
                    chunks.push(this.createChunk(currentChunk.name, chunkContent, filePath, 'function'));
                }

                currentChunk = { name: match[match.length - 1] || 'anonymous', start: i };
            }
        }

        if (currentChunk) {
            const chunkContent = lines.slice(currentChunk.start).join('\n');
            chunks.push(this.createChunk(currentChunk.name, chunkContent, filePath, 'function'));
        }

        return chunks;
    }

    private parseRust(content: string, filePath: string): CodeChunk[] {
        const chunks: CodeChunk[] = [];
        const lines = content.split('\n');
        
        const fnRegex = /^(pub\s+)?fn\s+(\w+)\s*[<()]/;
        let currentChunk: { name: string; start: number } | null = null;

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const match = line.match(fnRegex);

            if (match) {
                if (currentChunk) {
                    const chunkContent = lines.slice(currentChunk.start, i).join('\n');
                    chunks.push(this.createChunk(currentChunk.name, chunkContent, filePath, 'function'));
                }

                currentChunk = { name: match[2], start: i };
            }
        }

        if (currentChunk) {
            const chunkContent = lines.slice(currentChunk.start).join('\n');
            chunks.push(this.createChunk(currentChunk.name, chunkContent, filePath, 'function'));
        }

        return chunks;
    }

    private parseGo(content: string, filePath: string): CodeChunk[] {
        const chunks: CodeChunk[] = [];
        const lines = content.split('\n');
        
        const funcRegex = /^func\s+(?:\([^)]+\)\s+)?(\w+)\s*\(/;
        let currentChunk: { name: string; start: number } | null = null;

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const match = line.match(funcRegex);

            if (match) {
                if (currentChunk) {
                    const chunkContent = lines.slice(currentChunk.start, i).join('\n');
                    chunks.push(this.createChunk(currentChunk.name, chunkContent, filePath, 'function'));
                }

                currentChunk = { name: match[1], start: i };
            }
        }

        if (currentChunk) {
            const chunkContent = lines.slice(currentChunk.start).join('\n');
            chunks.push(this.createChunk(currentChunk.name, chunkContent, filePath, 'function'));
        }

        return chunks;
    }

    private createChunk(name: string, content: string, filePath: string, type: string): CodeChunk {
        const lines = content.split('\n');
        const signature = lines[0].trim();
        const lineCount = lines.length;
        
        let difficulty = 1;
        if (lineCount > 30) {difficulty = 4;}
        else if (lineCount > 15) {difficulty = 3;}
        else if (lineCount > 5) {difficulty = 2;}

        return {
            name,
            type,
            content: content.trim(),
            signature,
            language: this.language,
            difficulty,
            filePath: path.relative(this.directory, filePath)
        };
    }
}
