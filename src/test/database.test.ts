import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { Database } from '../database';

suite('Database Tests', () => {
    let tempDir: string;
    let db: Database;

    setup(async () => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'db-test-'));
        db = new Database(tempDir);
        await db.init();
    });

    teardown(async () => {
        await db.close();
        fs.rmSync(tempDir, { recursive: true, force: true });
    });

    test('addRepository and getRepository', async () => {
        const id = await db.addRepository('test-repo', 'https://github.com/test/repo', '/path/to/repo', 'python');
        assert.ok(id > 0);

        const repo = await db.getRepository(id);
        assert.ok(repo);
        assert.strictEqual(repo!.name, 'test-repo');
        assert.strictEqual(repo!.url, 'https://github.com/test/repo');
        assert.strictEqual(repo!.language, 'python');
    });

    test('addRepository with null URL for local repos', async () => {
        const id = await db.addRepository('local-repo', null, '/local/path', 'typescript');
        const repo = await db.getRepository(id);
        assert.strictEqual(repo!.url, null);
    });

    test('listRepositories returns all repos', async () => {
        await db.addRepository('repo1', null, '/path1', 'python');
        await db.addRepository('repo2', null, '/path2', 'javascript');

        const repos = await db.listRepositories();
        assert.strictEqual(repos.length, 2);
        assert.ok(repos.some(r => r.name === 'repo1'));
        assert.ok(repos.some(r => r.name === 'repo2'));
    });

    test('listRepositories includes chunk counts', async () => {
        const repoId = await db.addRepository('repo-with-chunks', null, '/path', 'python');
        
        // Add some chunks
        await db.addCodeChunk({
            repoId,
            filePath: 'test.py',
            functionName: 'func1',
            content: 'def func1(): pass',
            signature: 'def func1():',
            language: 'python',
            difficulty: 1
        });
        
        await db.addCodeChunk({
            repoId,
            filePath: 'test.py',
            functionName: 'func2',
            content: 'def func2(): pass',
            signature: 'def func2():',
            language: 'python',
            difficulty: 2
        });

        const repos = await db.listRepositories();
        const repo = repos.find(r => r.name === 'repo-with-chunks');
        assert.ok(repo);
        assert.strictEqual(repo!.chunkCount, 2);
    });

    test('addCodeChunk and getChunksForReview', async () => {
        const repoId = await db.addRepository('test-repo', null, '/path', 'python');
        
        const chunkId = await db.addCodeChunk({
            repoId,
            filePath: 'module.py',
            functionName: 'test_function',
            content: 'def test_function():\n    return 42',
            signature: 'def test_function():',
            language: 'python',
            difficulty: 2
        });

        assert.ok(chunkId > 0);

        const chunks = await db.getChunksForReview();
        assert.strictEqual(chunks.length, 1);
        assert.strictEqual(chunks[0].functionName, 'test_function');
        assert.strictEqual(chunks[0].difficulty, 2);
    });

    test('getChunksForReview filters by repoId', async () => {
        const repo1 = await db.addRepository('repo1', null, '/path1', 'python');
        const repo2 = await db.addRepository('repo2', null, '/path2', 'python');

        await db.addCodeChunk({
            repoId: repo1,
            filePath: 'test.py',
            functionName: 'func1',
            content: 'def func1(): pass',
            signature: 'def func1():',
            language: 'python',
            difficulty: 1
        });

        await db.addCodeChunk({
            repoId: repo2,
            filePath: 'test.py',
            functionName: 'func2',
            content: 'def func2(): pass',
            signature: 'def func2():',
            language: 'python',
            difficulty: 1
        });

        const chunks = await db.getChunksForReview(repo1);
        assert.strictEqual(chunks.length, 1);
        assert.strictEqual(chunks[0].functionName, 'func1');
    });

    test('addReview updates chunk scheduling', async () => {
        const repoId = await db.addRepository('test-repo', null, '/path', 'python');
        const chunkId = await db.addCodeChunk({
            repoId,
            filePath: 'test.py',
            functionName: 'func',
            content: 'def func(): pass',
            signature: 'def func():',
            language: 'python',
            difficulty: 1
        });

        const nextReview = new Date();
        nextReview.setDate(nextReview.getDate() + 3);

        await db.addReview({
            chunkId,
            date: new Date(),
            accuracy: 90,
            wpm: 45.5,
            nextReviewDate: nextReview,
            interval: 3,
            easeFactor: 2.5,
            repetitions: 1
        });

        // After review, chunk should still appear in due list if nextReviewDate <= now
        // But since we set it to 3 days from now, it shouldn't appear
        const chunks = await db.getChunksForReview();
        assert.strictEqual(chunks.length, 0);
    });

    test('getStats returns correct statistics', async () => {
        const repoId = await db.addRepository('test-repo', null, '/path', 'python');
        const chunkId = await db.addCodeChunk({
            repoId,
            filePath: 'test.py',
            functionName: 'func',
            content: 'def func(): pass',
            signature: 'def func():',
            language: 'python',
            difficulty: 1
        });

        await db.addReview({
            chunkId,
            date: new Date(),
            accuracy: 85,
            wpm: 40,
            nextReviewDate: new Date(),
            interval: 1,
            easeFactor: 2.5,
            repetitions: 1
        });

        const stats = await db.getStats();
        assert.strictEqual(stats.totalChunks, 1);
        assert.strictEqual(stats.reviewsToday, 1);
        assert.strictEqual(stats.averageAccuracy, 85);
        assert.strictEqual(stats.averageWpm, 40);
    });

    test('deleteRepository removes repo and associated data', async () => {
        const repoId = await db.addRepository('to-delete', null, '/path', 'python');
        const chunkId = await db.addCodeChunk({
            repoId,
            filePath: 'test.py',
            functionName: 'func',
            content: 'def func(): pass',
            signature: 'def func():',
            language: 'python',
            difficulty: 1
        });

        await db.addReview({
            chunkId,
            date: new Date(),
            accuracy: 100,
            wpm: 50,
            nextReviewDate: new Date(),
            interval: 1,
            easeFactor: 2.6,
            repetitions: 1
        });

        await db.deleteRepository(repoId);

        const repo = await db.getRepository(repoId);
        assert.strictEqual(repo, null);

        const chunks = await db.getChunksForReview();
        assert.strictEqual(chunks.length, 0);
    });

    test('handles database initialization', async () => {
        // Database should be initialized automatically when first method is called
        const freshDb = new Database(tempDir);
        const repos = await freshDb.listRepositories();
        assert.ok(Array.isArray(repos));
        await freshDb.close();
    });

    test('getChunksForReview includes chunks with no reviews', async () => {
        const repoId = await db.addRepository('test-repo', null, '/path', 'python');
        await db.addCodeChunk({
            repoId,
            filePath: 'test.py',
            functionName: 'new_func',
            content: 'def new_func(): pass',
            signature: 'def new_func():',
            language: 'python',
            difficulty: 1
        });

        // New chunks should be due immediately
        const chunks = await db.getChunksForReview();
        assert.strictEqual(chunks.length, 1);
        assert.strictEqual(chunks[0].functionName, 'new_func');
    });

    test('getChunksForReview respects limit parameter', async () => {
        const repoId = await db.addRepository('test-repo', null, '/path', 'python');
        
        // Add 5 chunks
        for (let i = 0; i < 5; i++) {
            await db.addCodeChunk({
                repoId,
                filePath: 'test.py',
                functionName: `func${i}`,
                content: `def func${i}(): pass`,
                signature: `def func${i}():`,
                language: 'python',
                difficulty: 1
            });
        }

        const chunks = await db.getChunksForReview(repoId, 3);
        assert.strictEqual(chunks.length, 3);
    });

    test('getStats with repoId filter', async () => {
        const repo1 = await db.addRepository('repo1', null, '/path1', 'python');
        const repo2 = await db.addRepository('repo2', null, '/path2', 'python');

        const chunk1 = await db.addCodeChunk({
            repoId: repo1,
            filePath: 'test.py',
            functionName: 'func1',
            content: 'def func1(): pass',
            signature: 'def func1():',
            language: 'python',
            difficulty: 1
        });

        await db.addCodeChunk({
            repoId: repo2,
            filePath: 'test.py',
            functionName: 'func2',
            content: 'def func2(): pass',
            signature: 'def func2():',
            language: 'python',
            difficulty: 1
        });

        await db.addReview({
            chunkId: chunk1,
            date: new Date(),
            accuracy: 90,
            wpm: 45,
            nextReviewDate: new Date(),
            interval: 1,
            easeFactor: 2.5,
            repetitions: 1
        });

        const stats1 = await db.getStats(repo1);
        assert.strictEqual(stats1.totalChunks, 1);
        assert.strictEqual(stats1.reviewsToday, 1);

        const stats2 = await db.getStats(repo2);
        assert.strictEqual(stats2.totalChunks, 1);
        assert.strictEqual(stats2.reviewsToday, 0);
    });
});
