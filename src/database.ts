import * as path from 'path';
import * as fs from 'fs';
import initSqlJs from 'sql.js';

export interface Repository {
    id: number;
    name: string;
    url: string | null;
    path: string;
    language: string;
    createdAt: Date;
    chunkCount?: number;
}

export interface CodeChunk {
    id: number;
    repoId: number;
    filePath: string;
    functionName: string;
    content: string;
    signature: string;
    language: string;
    difficulty: number;
}

export interface Review {
    id: number;
    chunkId: number;
    date: Date;
    accuracy: number;
    wpm: number;
    nextReviewDate: Date;
    interval: number;
    easeFactor: number;
    repetitions: number;
}

export interface ChunkWithReview extends CodeChunk {
    nextReview: Date;
    repetitions: number;
    easeFactor: number;
    interval: number;
}

export class Database {
    private db: any = null;
    private dbPath: string;
    private SQL: any = null;

    constructor(storagePath: string) {
        // Ensure storage directory exists
        if (!fs.existsSync(storagePath)) {
            fs.mkdirSync(storagePath, { recursive: true });
        }
        this.dbPath = path.join(storagePath, 'code-memorizer.db');
    }

    async init(): Promise<void> {
        const SQL = await initSqlJs();
        this.SQL = SQL;
        
        // Load existing database or create new
        if (fs.existsSync(this.dbPath)) {
            const filebuffer = fs.readFileSync(this.dbPath);
            this.db = new SQL.Database(filebuffer);
        } else {
            this.db = new SQL.Database();
        }

        // Create tables
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS repositories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                url TEXT,
                path TEXT NOT NULL,
                language TEXT NOT NULL,
                createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS code_chunks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                repoId INTEGER NOT NULL,
                filePath TEXT NOT NULL,
                functionName TEXT NOT NULL,
                content TEXT NOT NULL,
                signature TEXT NOT NULL,
                language TEXT NOT NULL,
                difficulty INTEGER DEFAULT 1,
                FOREIGN KEY (repoId) REFERENCES repositories(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS reviews (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                chunkId INTEGER NOT NULL,
                date DATETIME DEFAULT CURRENT_TIMESTAMP,
                accuracy REAL NOT NULL,
                wpm REAL NOT NULL,
                nextReviewDate DATETIME NOT NULL,
                interval INTEGER DEFAULT 0,
                easeFactor REAL DEFAULT 2.5,
                repetitions INTEGER DEFAULT 0,
                FOREIGN KEY (chunkId) REFERENCES code_chunks(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_reviews_nextDate ON reviews(nextReviewDate);
            CREATE INDEX IF NOT EXISTS idx_chunks_repoId ON code_chunks(repoId);
        `);

        this.save();
    }

    private save(): void {
        if (this.db) {
            const data = this.db.export();
            fs.writeFileSync(this.dbPath, Buffer.from(data));
        }
    }

    async addRepository(name: string, url: string | null, path: string, language: string): Promise<number> {
        if (!this.db) { await this.init(); }
        
        const stmt = this.db.prepare(
            'INSERT INTO repositories (name, url, path, language) VALUES (?, ?, ?, ?)'
        );
        stmt.run([name, url, path, language]);
        stmt.free();
        
        const result = this.db.exec('SELECT last_insert_rowid() as id');
        this.save();
        return result[0].values[0][0] as number;
    }

    async getRepository(id: number): Promise<Repository | null> {
        if (!this.db) { await this.init(); }
        
        const stmt = this.db.prepare('SELECT * FROM repositories WHERE id = ?');
        stmt.bind([id]);
        const row = stmt.step() ? stmt.getAsObject() : null;
        stmt.free();
        
        if (!row) { return null; }
        
        const countStmt = this.db.prepare('SELECT COUNT(*) as count FROM code_chunks WHERE repoId = ?');
        countStmt.bind([id]);
        const countRow = countStmt.step() ? countStmt.getAsObject() : { count: 0 };
        countStmt.free();
        
        return {
            ...row,
            createdAt: new Date(row.createdAt as string),
            chunkCount: countRow.count as number
        } as Repository;
    }

    async listRepositories(): Promise<Repository[]> {
        if (!this.db) { await this.init(); }
        
        const result = this.db.exec(`
            SELECT r.*, COUNT(c.id) as chunkCount 
            FROM repositories r 
            LEFT JOIN code_chunks c ON r.id = c.repoId 
            GROUP BY r.id 
            ORDER BY r.createdAt DESC
        `);

        if (result.length === 0) { return []; }

        const columns = result[0].columns;
        return result[0].values.map((row: any[]) => {
            const obj: any = {};
            columns.forEach((col: string, i: number) => obj[col] = row[i]);
            return {
                ...obj,
                createdAt: new Date(obj.createdAt)
            } as Repository;
        });
    }

    async addCodeChunk(chunk: Omit<CodeChunk, 'id'>): Promise<number> {
        if (!this.db) { await this.init(); }
        
        const stmt = this.db.prepare(
            `INSERT INTO code_chunks (repoId, filePath, functionName, content, signature, language, difficulty)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        stmt.run([
            chunk.repoId, chunk.filePath, chunk.functionName, 
            chunk.content, chunk.signature, chunk.language, chunk.difficulty
        ]);
        stmt.free();
        
        const result = this.db.exec('SELECT last_insert_rowid() as id');
        this.save();
        return result[0].values[0][0] as number;
    }

    async getChunksForReview(repoId?: number, limit = 20): Promise<ChunkWithReview[]> {
        if (!this.db) { await this.init(); }
        
        let query = `
            SELECT 
                c.*,
                COALESCE(r.nextReviewDate, datetime('now')) as nextReview,
                COALESCE(r.repetitions, 0) as repetitions,
                COALESCE(r.easeFactor, 2.5) as easeFactor,
                COALESCE(r.interval, 0) as interval
            FROM code_chunks c
            LEFT JOIN (
                SELECT chunkId, MAX(date) as maxDate
                FROM reviews
                GROUP BY chunkId
            ) latest ON c.id = latest.chunkId
            LEFT JOIN reviews r ON latest.chunkId = r.chunkId AND latest.maxDate = r.date
            WHERE (r.nextReviewDate IS NULL OR r.nextReviewDate <= datetime('now'))
        `;
        
        const params: any[] = [];
        if (repoId) {
            query += ' AND c.repoId = ?';
            params.push(repoId);
        }
        
        query += ' ORDER BY COALESCE(r.nextReviewDate, datetime(\'now\')), c.difficulty LIMIT ?';
        params.push(limit);
        
        const stmt = this.db.prepare(query);
        stmt.bind(params);
        
        const chunks: ChunkWithReview[] = [];
        while (stmt.step()) {
            const row = stmt.getAsObject();
            chunks.push({
                ...row,
                nextReview: new Date(row.nextReview as string),
            } as ChunkWithReview);
        }
        stmt.free();
        
        return chunks;
    }

    async addReview(review: Omit<Review, 'id'>): Promise<number> {
        if (!this.db) { await this.init(); }
        
        const stmt = this.db.prepare(
            `INSERT INTO reviews (chunkId, accuracy, wpm, nextReviewDate, interval, easeFactor, repetitions)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        stmt.run([
            review.chunkId, review.accuracy, review.wpm,
            review.nextReviewDate.toISOString(), review.interval, 
            review.easeFactor, review.repetitions
        ]);
        stmt.free();
        
        const result = this.db.exec('SELECT last_insert_rowid() as id');
        this.save();
        return result[0].values[0][0] as number;
    }

    async getStats(repoId?: number): Promise<{
        totalChunks: number;
        reviewsToday: number;
        dueForReview: number;
        averageAccuracy: number;
        averageWpm: number;
    }> {
        if (!this.db) { await this.init(); }
        
        const repoFilter = repoId ? 'AND c.repoId = ?' : '';
        const params = repoId ? [repoId, repoId, repoId, repoId] : [];
        
        const query = `
            WITH 
            total AS (
                SELECT COUNT(*) as count 
                FROM code_chunks c 
                WHERE 1=1 ${repoFilter}
            ),
            today AS (
                SELECT COUNT(*) as count 
                FROM reviews r
                JOIN code_chunks c ON r.chunkId = c.id
                WHERE date(r.date) = date('now') ${repoFilter}
            ),
            due AS (
                SELECT COUNT(*) as count 
                FROM code_chunks c
                LEFT JOIN (
                    SELECT chunkId, MAX(date) as maxDate 
                    FROM reviews 
                    GROUP BY chunkId
                ) latest ON c.id = latest.chunkId
                LEFT JOIN reviews r ON latest.chunkId = r.chunkId AND latest.maxDate = r.date
                WHERE (r.nextReviewDate IS NULL OR r.nextReviewDate <= datetime('now'))
                ${repoFilter}
            ),
            avgs AS (
                SELECT 
                    AVG(accuracy) as avgAccuracy,
                    AVG(wpm) as avgWpm
                FROM reviews r
                JOIN code_chunks c ON r.chunkId = c.id
                WHERE 1=1 ${repoFilter}
            )
            SELECT 
                total.count as totalChunks,
                today.count as reviewsToday,
                due.count as dueForReview,
                COALESCE(avgs.avgAccuracy, 0) as averageAccuracy,
                COALESCE(avgs.avgWpm, 0) as averageWpm
            FROM total, today, due, avgs
        `;
        
        const stmt = this.db.prepare(query);
        stmt.bind(params);
        
        let result: any = {
            totalChunks: 0,
            reviewsToday: 0,
            dueForReview: 0,
            averageAccuracy: 0,
            averageWpm: 0
        };
        
        if (stmt.step()) {
            result = stmt.getAsObject();
        }
        stmt.free();
        
        return {
            totalChunks: result.totalChunks as number,
            reviewsToday: result.reviewsToday as number,
            dueForReview: result.dueForReview as number,
            averageAccuracy: Math.round((result.averageAccuracy as number || 0) * 10) / 10,
            averageWpm: Math.round((result.averageWpm as number || 0) * 10) / 10
        };
    }

    async deleteRepository(id: number): Promise<void> {
        if (!this.db) { await this.init(); }
        
        const stmt = this.db.prepare('DELETE FROM repositories WHERE id = ?');
        stmt.run([id]);
        stmt.free();
        this.save();
    }

    async close(): Promise<void> {
        if (this.db) {
            this.save();
            this.db.close();
            this.db = null;
        }
    }
}
