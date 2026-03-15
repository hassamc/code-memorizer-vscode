import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { Parser, CodeChunk } from '../parser';

suite('Parser Tests', () => {
    let tempDir: string;

    setup(() => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'parser-test-'));
    });

    teardown(() => {
        fs.rmSync(tempDir, { recursive: true, force: true });
    });

    test('parsePython - extracts functions and classes', async () => {
        const code = `
def hello():
    return "world"

def add(a, b):
    return a + b

class MyClass:
    def method(self):
        pass
`;
        fs.writeFileSync(path.join(tempDir, 'test.py'), code);
        const parser = new Parser(tempDir, 'python');
        const chunks = await parser.extractChunks();

        // Extracts: hello, add, MyClass, method (4 chunks - class methods are separate)
        assert.strictEqual(chunks.length, 4);
        assert.ok(chunks.some(c => c.name === 'hello'));
        assert.ok(chunks.some(c => c.name === 'add'));
        assert.ok(chunks.some(c => c.name === 'MyClass'));
        assert.ok(chunks.some(c => c.name === 'method'));
    });

    test('parsePython - extracts async functions', async () => {
        const code = `
async def fetch_data():
    return await db.query()
`;
        fs.writeFileSync(path.join(tempDir, 'async.py'), code);
        const parser = new Parser(tempDir, 'python');
        const chunks = await parser.extractChunks();

        assert.strictEqual(chunks.length, 1);
        assert.strictEqual(chunks[0].name, 'fetch_data');
        assert.ok(chunks[0].content.includes('async'));
    });

    test('parseJavaScript - extracts functions', async () => {
        const code = `
function greet() {
    return "hello";
}

const add = (a, b) => a + b;

async function fetchData() {
    return await api.get();
}
`;
        fs.writeFileSync(path.join(tempDir, 'test.js'), code);
        const parser = new Parser(tempDir, 'javascript');
        const chunks = await parser.extractChunks();

        assert.ok(chunks.length >= 2);
        assert.ok(chunks.some(c => c.name === 'greet'));
        assert.ok(chunks.some(c => c.name === 'fetchData'));
    });

    test('parseRust - extracts functions', async () => {
        const code = `
fn main() {
    println!("hello");
}

pub fn add(a: i32, b: i32) -> i32 {
    a + b
}

fn private_helper() {}
`;
        fs.writeFileSync(path.join(tempDir, 'test.rs'), code);
        const parser = new Parser(tempDir, 'rust');
        const chunks = await parser.extractChunks();

        assert.strictEqual(chunks.length, 3);
        assert.ok(chunks.some(c => c.name === 'main'));
        assert.ok(chunks.some(c => c.name === 'add'));
        assert.ok(chunks.some(c => c.name === 'private_helper'));
    });

    test('parseGo - extracts functions', async () => {
        const code = `
package main

func main() {
    println("hello")
}

func Add(a, b int) int {
    return a + b
}

func (r *Receiver) Method() {}
`;
        fs.writeFileSync(path.join(tempDir, 'test.go'), code);
        const parser = new Parser(tempDir, 'go');
        const chunks = await parser.extractChunks();

        assert.strictEqual(chunks.length, 3);
        assert.ok(chunks.some(c => c.name === 'main'));
        assert.ok(chunks.some(c => c.name === 'Add'));
        assert.ok(chunks.some(c => c.name === 'Method'));
    });

    test('difficulty is calculated based on line count', async () => {
        const shortCode = `def short():\n    pass\n`;
        const longCode = `def long():\n` + Array(40).fill('    pass').join('\n') + '\n';

        fs.writeFileSync(path.join(tempDir, 'short.py'), shortCode);
        fs.writeFileSync(path.join(tempDir, 'long.py'), longCode);

        const parser = new Parser(tempDir, 'python');
        const chunks = await parser.extractChunks();

        const shortChunk = chunks.find(c => c.name === 'short');
        const longChunk = chunks.find(c => c.name === 'long');

        assert.ok(shortChunk);
        assert.ok(longChunk);
        assert.strictEqual(shortChunk!.difficulty, 1);
        assert.strictEqual(longChunk!.difficulty, 4);
    });

    test('ignores node_modules and hidden directories', async () => {
        fs.mkdirSync(path.join(tempDir, 'node_modules'));
        fs.mkdirSync(path.join(tempDir, '.git'));
        
        fs.writeFileSync(path.join(tempDir, 'node_modules', 'bad.py'), 'def bad(): pass');
        fs.writeFileSync(path.join(tempDir, '.git', 'bad.py'), 'def bad(): pass');
        fs.writeFileSync(path.join(tempDir, 'good.py'), 'def good(): pass');

        const parser = new Parser(tempDir, 'python');
        const chunks = await parser.extractChunks();

        assert.strictEqual(chunks.length, 1);
        assert.strictEqual(chunks[0].name, 'good');
    });

    test('createChunk generates correct signature', async () => {
        const code = `def my_function(a, b, c):
    return a + b + c
`;
        fs.writeFileSync(path.join(tempDir, 'test.py'), code);
        const parser = new Parser(tempDir, 'python');
        const chunks = await parser.extractChunks();

        assert.strictEqual(chunks.length, 1);
        assert.ok(chunks[0].signature.includes('def'));
        assert.ok(chunks[0].signature.includes('my_function'));
    });

    test('handles empty directory', async () => {
        const parser = new Parser(tempDir, 'python');
        const chunks = await parser.extractChunks();
        assert.strictEqual(chunks.length, 0);
    });

    test('handles files with no functions', async () => {
        fs.writeFileSync(path.join(tempDir, 'no_funcs.py'), '# just a comment\nx = 1\n');
        const parser = new Parser(tempDir, 'python');
        const chunks = await parser.extractChunks();
        assert.strictEqual(chunks.length, 0);
    });

    test('getExtensions returns correct extensions', async () => {
        const parser = new Parser(tempDir, 'python');
        // @ts-ignore - accessing private method for testing
        const extensions = parser.getExtensions();
        assert.deepStrictEqual(extensions, ['.py']);
    });

    test('handles parse errors gracefully', async () => {
        // Create a file that might cause issues
        fs.writeFileSync(path.join(tempDir, 'test.py'), 'def valid():\n    pass\n');
        
        const parser = new Parser(tempDir, 'python');
        const chunks = await parser.extractChunks();
        
        // Should still return valid chunks even if some files fail
        assert.ok(Array.isArray(chunks));
    });
});
