# Code Memorizer - VS Code Extension 🧠⌨️

> **Anki for Codebases** - Memorize code through typing with spaced repetition, directly in VS Code!

## Features

✨ **Core Features:**
- 🎯 **Typing Practice** - Type code from memory with progressive hints
- 🔄 **Spaced Repetition** - SM-2 algorithm optimizes review timing
- 💡 **Progressive Hints** - Reveal signature → types → keywords → full code
- 📊 **Accuracy Tracking** - Character-level accuracy + WPM metrics
- 🔍 **Multi-Language** - Supports Python, JavaScript/TypeScript, Rust, Go
- 🌐 **GitHub Integration** - Clone and learn from any public repo

## Installation

### From VSIX (Manual)
```bash
cd code-memorizer-vscode
npm install
npm run compile
vsce package
code --install-extension code-memorizer-0.1.0.vsix
```

### From VS Code Marketplace (when published)
Search for "Code Memorizer" in the Extensions panel.

## Usage

### 1. Ingest a Repository

Open the Command Palette (`Ctrl+Shift+P`) and run:
```
Code Memorizer: Ingest Repository
```

Enter a GitHub URL or local path:
- `https://github.com/openai/openai-agents-python`
- `/home/user/my-project`

### 2. Start Training

**Option A:** Click the ▶️ play button in the "Due for Review" panel

**Option B:** Run `Code Memorizer: Start Training` from Command Palette

**Option C:** Click any repository in the "Repositories" panel

### 3. Training Interface

```
┌─────────────────────────────────────────────┐
│ Chunk 5/20                    15 due        │
├─────────────────────────────────────────────┤
│ src/agents/router.py                        │
│ route_agent                                 │
│ Language: python | Difficulty: ⭐⭐          │
├─────────────────────────────────────────────┤
│ async def ______(                           │
│     ______: ______                          │
│ ) -> ______:                                │
│     ...                                     │
├─────────────────────────────────────────────┤
│ [Show Hint (h)]  Hint Level: Signature Only │
├─────────────────────────────────────────────┤
│ Type the code from memory...                │
│                                             │
│                                             │
├─────────────────────────────────────────────┤
│ [Submit (Ctrl+Enter)]  [Skip]               │
└─────────────────────────────────────────────┘
```

### 4. Review Results

After submitting, see:
- ✅ Accuracy percentage with quality rating
- ⚡ WPM (words per minute)
- 📝 Side-by-side comparison
- 📅 Next review date

## Spaced Repetition (SM-2)

Code Memorizer uses the proven SM-2 algorithm:

| Quality | Description | Effect |
|---------|-------------|--------|
| 5 | Perfect (95%+) | +5 days, +ease |
| 4 | Good (85-94%) | +3 days |
| 3 | Okay (75-84%) | +1 day |
| 2 | Hard (60-74%) | Reset, review sooner |
| 1 | Very Hard (40-59%) | Reset |
| 0 | Blackout (<40%) | Reset, review tomorrow |

## Views

### 📁 Repositories Panel
List all ingested repositories with chunk counts. Click to train on a specific repo.

### 📊 Statistics Panel
- Total chunks
- Reviews today
- Due for review
- Average accuracy
- Average WPM

### ⏰ Due for Review Panel
Quick access to chunks needing practice. Shows next 10 due items.

## Progressive Hints

Learn gradually without frustration:

**Level 1: Signature Only**
```python
async def ______(______: ______) -> ______:
    ...
```

**Level 2: Types Revealed**
```python
async def ______(state: AgentState) -> AgentResponse:
    ...
```

**Level 3: Keywords Revealed**
```python
async def ______(state: AgentState) -> AgentResponse:
    if ______.______ == "______":
        return ______
    ...
```

**Level 4: Full Code**
```python
async def process_agent(state: AgentState) -> AgentResponse:
    if state.intent == "analysis":
        return analysis_agent
    ...
```

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Ctrl+Enter` | Submit answer |
| `Ctrl+H` / Click "Show Hint" | Reveal next hint |
| `Tab` | Skip current chunk |

## Configuration

Settings (`settings.json`):

```json
{
    "codeMemorizer.dailyGoal": 20,
    "codeMemorizer.targetAccuracy": 90,
    "codeMemorizer.showLineNumbers": true
}
```

## Use Cases

### 🎓 Memorize Framework Internals
```
Code Memorizer: Ingest Repository
→ https://github.com/fastapi/fastapi
```

### 💼 Internalize Your Codebase
```
Code Memorizer: Ingest Repository
→ /home/user/work-project
```

### 🧩 Learn Algorithms
```
Code Memorizer: Ingest Repository
→ https://github.com/TheAlgorithms/Python
```

## Development

```bash
git clone https://github.com/yourusername/code-memorizer-vscode.git
cd code-memorizer-vscode
npm install
npm run watch          # Start TypeScript compiler
# Press F5 in VS Code to launch Extension Development Host
```

## Architecture

```
src/
├── extension.ts              # Main entry point
├── codeMemorizerProvider.ts  # Core provider logic
├── database.ts               # SQLite operations
├── parser.ts                 # Code extraction
├── sm2.ts                    # Spaced repetition algorithm
├── trainerPanel.ts           # Training webview UI
├── statsPanel.ts             # Statistics webview UI
└── treeProviders.ts          # Sidebar tree views
```

## Roadmap

- [ ] More languages (C++, Java, Ruby, etc.)
- [ ] Import/Export Anki decks
- [ ] GitHub Gist sync
- [ ] Team/shared repositories
- [ ] Difficulty auto-detection with AST
- [ ] Integration with VS Code's test explorer

## License

MIT License - see LICENSE file.

---

**Happy memorizing!** 🧠⌨️
