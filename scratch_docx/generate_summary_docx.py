import docx
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
import os

def create_document():
    doc = docx.Document()
    
    # ── Page Margins ──
    for section in doc.sections:
        section.top_margin = Inches(1.0)
        section.bottom_margin = Inches(1.0)
        section.left_margin = Inches(1.0)
        section.right_margin = Inches(1.0)
        
    # ── Color Palette ──
    COLOR_PRIMARY = RGBColor(30, 58, 138)     # Deep Navy (#1E3A8A)
    COLOR_SECONDARY = RGBColor(59, 130, 246)  # Electric Blue (#3B82F6)
    COLOR_DARK = RGBColor(15, 23, 42)         # Slate 900 (#0F172A)
    COLOR_MUTED = RGBColor(100, 116, 139)     # Slate 500 (#64748B)
    
    HEX_PRIMARY = "1E3A8A"
    HEX_LIGHT_BG = "F8FAFC"
    HEX_BORDER = "CBD5E1"
    HEX_CALLOUT_BG = "EFF6FF"
    HEX_CALLOUT_BORDER = "3B82F6"
    
    # Helper: Set Cell Shading
    def set_cell_shading(cell, color_hex):
        shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{color_hex}"/>')
        cell._tc.get_or_add_tcPr().append(shading)
        
    # Helper: Set Cell Margins (padding)
    def set_cell_margins(cell, top=100, bottom=100, left=150, right=150):
        tcPr = cell._tc.get_or_add_tcPr()
        tcMar = parse_xml(f'<w:tcMar {nsdecls("w")}><w:top w:w="{top}" w:type="dxa"/><w:bottom w:w="{bottom}" w:type="dxa"/><w:left w:w="{left}" w:type="dxa"/><w:right w:w="{right}" w:type="dxa"/></w:tcMar>')
        tcPr.append(tcMar)

    # Helper: Add Styled Headings
    def add_custom_heading(text, level=1):
        p = doc.add_paragraph()
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.bold = True
        run.font.name = "Arial"
        if level == 1:
            run.font.size = Pt(18)
            run.font.color.rgb = COLOR_PRIMARY
            p.paragraph_format.space_before = Pt(16)
            p.paragraph_format.space_after = Pt(6)
        elif level == 2:
            run.font.size = Pt(14)
            run.font.color.rgb = COLOR_SECONDARY
            p.paragraph_format.space_before = Pt(12)
            p.paragraph_format.space_after = Pt(4)
        elif level == 3:
            run.font.size = Pt(12)
            run.font.color.rgb = COLOR_DARK
            p.paragraph_format.space_before = Pt(8)
            p.paragraph_format.space_after = Pt(2)
        return p

    # Helper: Add Body Paragraph
    def add_body_p(text, bold_prefix="", italic=False):
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(6)
        p.paragraph_format.line_spacing = 1.15
        if bold_prefix:
            r_bold = p.add_run(bold_prefix)
            r_bold.bold = True
            r_bold.font.name = "Arial"
            r_bold.font.size = Pt(10.5)
            r_bold.font.color.rgb = COLOR_DARK
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(10.5)
        run.font.color.rgb = COLOR_DARK
        run.italic = italic
        return p

    # Helper: Add Bullet
    def add_bullet(text, bold_prefix=""):
        p = doc.add_paragraph(style='List Bullet')
        p.paragraph_format.space_after = Pt(3)
        p.paragraph_format.line_spacing = 1.15
        if bold_prefix:
            r_bold = p.add_run(bold_prefix)
            r_bold.bold = True
            r_bold.font.name = "Arial"
            r_bold.font.size = Pt(10)
            r_bold.font.color.rgb = COLOR_DARK
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(10)
        run.font.color.rgb = COLOR_DARK
        return p

    # Helper: Add Callout Box
    def add_callout(text, title="KEY TAKEAWAY"):
        table = doc.add_table(rows=1, cols=1)
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        table.autofit = False
        cell = table.cell(0, 0)
        cell.width = Inches(6.5)
        set_cell_shading(cell, HEX_CALLOUT_BG)
        set_cell_margins(cell, top=140, bottom=140, left=200, right=200)
        
        # Left border highlight
        tcPr = cell._tc.get_or_add_tcPr()
        borders = parse_xml(f'<w:tcBorders {nsdecls("w")}><w:left w:val="single" w:sz="24" w:space="0" w:color="{HEX_CALLOUT_BORDER}"/><w:top w:val="none"/><w:right w:val="none"/><w:bottom w:val="none"/></w:tcBorders>')
        tcPr.append(borders)
        
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(2)
        r_title = p.add_run(f"📌 {title}: ")
        r_title.bold = True
        r_title.font.name = "Arial"
        r_title.font.size = Pt(10)
        r_title.font.color.rgb = COLOR_PRIMARY
        
        r_text = p.add_run(text)
        r_text.font.name = "Arial"
        r_text.font.size = Pt(10)
        r_text.font.color.rgb = COLOR_DARK
        doc.add_paragraph().paragraph_format.space_after = Pt(4)

    # Helper: Add Styled Table
    def create_styled_table(headers, rows_data, col_widths=None):
        table = doc.add_table(rows=len(rows_data) + 1, cols=len(headers))
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        table.autofit = False
        
        # Header Row
        hdr_row = table.rows[0]
        hdr_row._tr.get_or_add_trPr().append(parse_xml(f'<w:tblHeader {nsdecls("w")}/>'))
        for i, h in enumerate(headers):
            cell = hdr_row.cells[i]
            if col_widths and i < len(col_widths):
                cell.width = Inches(col_widths[i])
            set_cell_shading(cell, HEX_PRIMARY)
            set_cell_margins(cell, top=120, bottom=120, left=140, right=140)
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.space_before = Pt(0)
            run = p.add_run(h)
            run.bold = True
            run.font.name = "Arial"
            run.font.size = Pt(9.5)
            run.font.color.rgb = RGBColor(255, 255, 255)
            
        # Data Rows
        for r_idx, row in enumerate(rows_data):
            row_elem = table.rows[r_idx + 1]
            bg_color = HEX_LIGHT_BG if r_idx % 2 == 1 else "FFFFFF"
            for c_idx, val in enumerate(row):
                cell = row_elem.cells[c_idx]
                if col_widths and c_idx < len(col_widths):
                    cell.width = Inches(col_widths[c_idx])
                set_cell_shading(cell, bg_color)
                set_cell_margins(cell, top=80, bottom=80, left=140, right=140)
                
                # light bottom border
                tcPr = cell._tc.get_or_add_tcPr()
                borders = parse_xml(f'<w:tcBorders {nsdecls("w")}><w:bottom w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/><w:top w:val="none"/><w:left w:val="none"/><w:right w:val="none"/></w:tcBorders>')
                tcPr.append(borders)
                
                p = cell.paragraphs[0]
                p.paragraph_format.space_after = Pt(0)
                p.paragraph_format.space_before = Pt(0)
                run = p.add_run(val)
                run.font.name = "Arial"
                run.font.size = Pt(9)
                run.font.color.rgb = COLOR_DARK
        doc.add_paragraph().paragraph_format.space_after = Pt(4)

    # ══════════════════════════════════════════════════════════════
    # DOCUMENT COVER / TITLE HEADER
    # ══════════════════════════════════════════════════════════════
    title_p = doc.add_paragraph()
    title_p.paragraph_format.space_before = Pt(10)
    title_p.paragraph_format.space_after = Pt(4)
    t_run = title_p.add_run("AutoDev AI — Complete System Architecture & Engineering Report")
    t_run.bold = True
    t_run.font.name = "Arial"
    t_run.font.size = Pt(24)
    t_run.font.color.rgb = COLOR_PRIMARY
    
    sub_p = doc.add_paragraph()
    sub_p.paragraph_format.space_after = Pt(16)
    s_run = sub_p.add_run("Deep Technical Breakdown: Multi-Agent Collaboration, LangGraph Workflow Engine, RAG with ChromaDB, Model Context Protocol (MCP), and Full-Stack Execution Loop")
    s_run.font.name = "Arial"
    s_run.font.size = Pt(12)
    s_run.font.color.rgb = COLOR_MUTED
    
    # Metadata Box
    meta_table = doc.add_table(rows=1, cols=3)
    meta_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    meta_cols = [Inches(2.1), Inches(2.2), Inches(2.2)]
    for i, c in enumerate(meta_table.rows[0].cells):
        c.width = meta_cols[i]
        set_cell_shading(c, HEX_LIGHT_BG)
        set_cell_margins(c, 80, 80, 100, 100)
    
    p0 = meta_table.rows[0].cells[0].paragraphs[0]
    p0.add_run("Document Version: ").bold = True
    p0.add_run("1.0.0 (Production)")
    
    p1 = meta_table.rows[0].cells[1].paragraphs[0]
    p1.add_run("Date: ").bold = True
    p1.add_run("September 2026")
    
    p2 = meta_table.rows[0].cells[2].paragraphs[0]
    p2.add_run("Target Audience: ").bold = True
    p2.add_run("Engineers & Reviewers")
    
    doc.add_paragraph().paragraph_format.space_after = Pt(10)

    # ══════════════════════════════════════════════════════════════
    # SECTION 1: EXECUTIVE SUMMARY
    # ══════════════════════════════════════════════════════════════
    add_custom_heading("1. Executive Summary & Core Mission", level=1)
    add_body_p(
        "AutoDev AI is a next-generation autonomous software development and engineering platform. "
        "Unlike generic single-turn AI code assistants or simple chatbots, AutoDev AI operates as an orchestrated ecosystem "
        "of 11 specialized autonomous agents powered by LangGraph, LangChain, Google Gemini 2.5/Flash LLMs, and Anthropic's Model Context Protocol (MCP). "
        "The system accepts high-level human engineering prompts, ingests real-world codebase repositories from GitHub or local storage, "
        "indexes code semantics via ChromaDB vector embeddings (RAG), plans architectural changes, drafts modular code patches, verifies code quality and security, "
        "simulates test cases, creates comprehensive documentation, and safely requests human authorization before executing filesystem alterations or pushing Git branches."
    )
    
    add_callout(
        "AutoDev AI implements a strictly non-destructive execution model: no agent can write or execute arbitrary filesystem changes until human approval is confirmed via the interactive dashboard.",
        "HUMAN-IN-THE-LOOP SAFETY"
    )

    # ══════════════════════════════════════════════════════════════
    # SECTION 2: HIGH-LEVEL ARCHITECTURE & TECH STACK
    # ══════════════════════════════════════════════════════════════
    add_custom_heading("2. High-Level Architecture & Technology Stack", level=1)
    add_body_p(
        "The project is structured as a full-stack distributed system composed of a Node.js/Express backend server, a reactive React + Vite frontend dashboard, "
        "a ChromaDB vector database container, a MongoDB database for document storage, and an in-process MCP (Model Context Protocol) tool execution subsystem."
    )
    
    headers_tech = ["Layer / Subsystem", "Technologies & Libraries", "Core Purpose & Responsibility"]
    rows_tech = [
        ["Frontend Dashboard", "React 18, Vite, React Router, Socket.IO Client, Lucide Icons, Pure CSS Tokens", "Interactive multi-agent monitoring, live streaming logs, approval UI, diff previewer, GitHub repo importer."],
        ["Backend API Server", "Node.js (ESM), Express.js, JWT (Access + HTTP-only Refresh), bcryptjs, CORS", "REST API endpoints for authentication, project management, repository handling, and workflow dispatching."],
        ["Workflow Orchestrator", "LangGraph (@langchain/langgraph), @langchain/core, @langchain/google-genai", "Stateful directed cyclic graph managing state transitions, agent handoffs, reflection loops, and checkpointers."],
        ["Vector Store / RAG", "ChromaDB, @langchain/community, GoogleGenerativeAIEmbeddings, TextSplitters", "Codebase semantic chunking, embedding generation, namespace isolation per project, and similarity retrieval."],
        ["Tool Subsystem (MCP)", "@modelcontextprotocol/sdk, simple-git, Zod schemas, In-Process Registry", "Standardized execution of 18 tools (FS reading/writing, terminal commands, AST diffs, test generation)."],
        ["Database Layer", "MongoDB, Mongoose ORM", "Persistent storage for User credentials, Project metadata, Repository records, and Audit Approval logs."],
        ["Real-time Streaming", "Socket.IO (WebSockets with HTTP fallback)", "Bi-directional real-time streaming of active agent node indicators, tool logs, diffs, and approval triggers."]
    ]
    create_styled_table(headers_tech, rows_tech, [1.4, 2.3, 2.8])

    # ══════════════════════════════════════════════════════════════
    # SECTION 3: THE 11 SPECIALIZED WORKFLOW AGENTS
    # ══════════════════════════════════════════════════════════════
    add_custom_heading("3. The 11 Autonomous Workflow Agents in Detail", level=1)
    add_body_p(
        "Each agent in the AutoDev AI pipeline is engineered with a strict single responsibility, specialized prompt engineering, and deterministic input/output schema validation using Zod."
    )
    
    agent_headers = ["Agent Name", "Node File", "Primary Function & Execution Logic", "Downstream Action"]
    agent_rows = [
        ["1. Repository Analyzer", "analyzer.js", "Scans directory layout, parses package.json/configs, identifies framework, language, entry points, and architectural style.", "Populates repositoryAnalysis state; hands off to Planner."],
        ["2. Planner Agent", "planner.js", "Deconstructs the user prompt into structured subtasks, dependencies, and required tool actions. Gathers initial context.", "Outputs structured plan ({ overview, subtasks }); routes to Architect."],
        ["3. Architect Agent", "architect.js", "Designs proposed folder structures, API signatures, database schemas, and sequence/class diagrams.", "Populates architecture state; hands off to Developer."],
        ["4. Developer Agent", "developer.js", "Queries ChromaDB RAG for code snippets, checks file contents via MCP read_file, and drafts exact patches and new files.", "Produces developerOutput ({ filesToModify, newFiles, patches })."],
        ["5. Reviewer Agent", "reviewer.js", "Inspects patches for code quality, adherence to conventions, edge-case bugs, and maintainability. Issues approved or needs_rework.", "If needs_rework, loops back to Developer (up to 3 retries); else to Security."],
        ["6. Security Agent", "security.js", "Performs static vulnerability scanning (OWASP Top 10, SQLi, XSS, hardcoded secrets, dangerous dependencies).", "If insecure/critical_risk, loops back to Developer; else to Tester."],
        ["7. Tester Agent", "tester.js", "Generates unit and integration test suites (Jest/Mocha), predicts failure edge-cases, and estimates coverage.", "If failureAnalysis detects blockers, loops back to Developer; else to Documentation."],
        ["8. Documentation Agent", "documentation.js", "Synthesizes 5 markdown documents: README.md, docs/api.md, docs/architecture.md, docs/installation.md, docs/developer-guide.md.", "Prepares documentationOutput in memory; routes to Approval."],
        ["9. Approval Node", "approval.js", "Halts LangGraph execution, builds a pendingApproval payload, emits socket notification, and waits for user decision.", "Routes to Execution (if approved), Planner (if modified), or END (if rejected)."],
        ["10. Execution Node", "execution.js", "Applies all approved file patches and writes new files to the local disk via MCP write_file and edit_file tools.", "Updates project memory in ChromaDB; routes to GitHub node."],
        ["11. GitHub Agent", "github.js", "Creates feature branches, commits file modifications, pushes to remote GitHub repository, and creates automated Pull Requests.", "Requests git authorization or completes workflow (END)."]
    ]
    create_styled_table(agent_headers, agent_rows, [1.3, 1.1, 2.7, 1.4])

    # ══════════════════════════════════════════════════════════════
    # SECTION 4: STATE MANAGEMENT & AUTONOMOUS REFLECTION LOOPS
    # ══════════════════════════════════════════════════════════════
    add_custom_heading("4. LangGraph State Schema & Autonomous Reflection Loops", level=1)
    add_body_p(
        "AutoDev AI leverages LangGraph's StateGraph to maintain a central state channel across the entire pipeline. "
        "The state schema is strictly defined in state.js with custom reducer functions that prevent data clobbering."
    )
    
    add_custom_heading("Autonomous Multi-Agent Reflection & Quality Loops", level=2)
    add_body_p(
        "A cornerstone feature of AutoDev AI is its self-correcting feedback mechanism. When the Developer Agent generates code patches:"
    )
    add_bullet("If issues or anti-patterns are found, it sets verdict = 'needs_rework' and attaches specific feedback. LangGraph routes the execution back to Developer with retryCount + 1.", "Reviewer Loop: ")
    add_bullet("If code introduces SQL injection, insecure regex, or hardcoded secrets, verdict is set to 'insecure' and routed back to Developer.", "Security Loop: ")
    add_bullet("If test generation indicates failing mocks or broken invariants, feedback is sent back to Developer for refinement.", "Tester Loop: ")
    add_bullet("To prevent infinite execution cycles, a MAX_RETRIES = 3 guardrail is enforced. If the threshold is exceeded, the graph gracefully falls back to the human Approval node with diagnostic notes.", "Loop Guardrails: ")

    # ══════════════════════════════════════════════════════════════
    # SECTION 5: MODEL CONTEXT PROTOCOL (MCP) TOOL ECOSYSTEM
    # ══════════════════════════════════════════════════════════════
    add_custom_heading("5. Model Context Protocol (MCP) Tool Ecosystem", level=1)
    add_body_p(
        "The backend incorporates Anthropic's Model Context Protocol (MCP) via an in-process tool registry and executor. "
        "This allows LLM agents to execute deterministic filesystem, linting, testing, and git operations with schema validation and retry policies without stdio child process overhead."
    )
    
    mcp_headers = ["Category", "Tool Name", "Functionality & Parameters"]
    mcp_rows = [
        ["AI Generation", "analyze_repository", "Deep structural and semantic scan of repository layout and dependencies."],
        ["AI Generation", "generate_architecture", "Produces folder layouts, API designs, and Mermaid diagram definitions."],
        ["AI Generation", "generate_readme / api_docs", "Generates comprehensive markdown documentation tailored to project code."],
        ["AI Generation", "generate_tests / review_code", "Synthesizes automated unit tests and performs code quality checks."],
        ["File Operations", "read_file / write_file", "Reads file contents safely and writes complete file strings with UTF-8 encoding."],
        ["File Operations", "create_file / delete_file", "Creates new nested files/directories or safely removes obsolete files."],
        ["File Operations", "edit_file / generate_diff", "Applies targeted snippet replacements and produces standard diff strings."],
        ["Repository Ops", "read_repository / search_repo", "Traverses directories recursively and performs regex/text keyword search."],
        ["Execution Ops", "run_tests / run_linter", "Executes local test runners (Jest/npm test) and linters (ESLint) in project root."],
        ["Execution Ops", "execute_terminal_command", "Safely executes whitelisted CLI commands within repository context."]
    ]
    create_styled_table(mcp_headers, mcp_rows, [1.4, 2.0, 3.1])

    # ══════════════════════════════════════════════════════════════
    # SECTION 6: RAG & VECTOR MEMORY (CHROMADB)
    # ══════════════════════════════════════════════════════════════
    add_custom_heading("6. Retrieval-Augmented Generation (RAG) & Semantic Memory", level=1)
    add_body_p(
        "To allow agents to understand massive codebases without exceeding LLM context windows, AutoDev AI implements a specialized RAG pipeline:"
    )
    add_bullet("Code files are split into syntax-aware semantic chunks using LangChain text splitters, preserving function and class boundaries.", "1. Code Chunking: ")
    add_bullet("Chunks are converted into high-dimensional vector embeddings using GoogleGenerativeAIEmbeddings.", "2. Embedding Generation: ")
    add_bullet("Embeddings are stored in ChromaDB using namespace-isolated collections (e.g., project_<id>), ensuring strict data multi-tenancy and zero cross-project leakage.", "3. Isolated Namespacing: ")
    add_bullet("When an agent (such as Developer or Architect) needs context, semantic similarity queries retrieve the top-k most relevant code snippets.", "4. Semantic Retrieval: ")

    # ══════════════════════════════════════════════════════════════
    # SECTION 7: REAL-TIME COLLABORATION & FRONTEND UI
    # ══════════════════════════════════════════════════════════════
    add_custom_heading("7. Real-time Communication & Interactive Frontend", level=1)
    add_body_p(
        "The frontend is designed with a sleek, modern glassmorphic dark interface built with React 18, Vite, and custom CSS design tokens. "
        "It provides a command center for engineers to observe multi-agent operations in real time."
    )
    add_bullet("Visual stepper showing Analyzer → Planner → Architect → Developer → Reviewer → Security → Tester → Docs → Approval with real-time status indicators (pending, running, completed, retrying).", "Live Pipeline Visualizer: ")
    add_bullet("Real-time terminal stream displaying tool invocations, log levels (info, warn, error, success, tool), and error diagnostics via Socket.IO.", "Execution Log Terminal: ")
    add_bullet("Interactive modal presenting the summary of changes, file impact list, risk rating (low, medium, high), and buttons for Approve, Reject, and Modify (with custom human feedback).", "Approval & Feedback Modal: ")
    add_bullet("Side-by-side snippet previews showing exact code replacements generated by the Developer Agent before they are committed.", "Diff Previewer: ")
    add_bullet("Direct OAuth connection to GitHub, allowing one-click cloning of public or private repositories into the workspace.", "GitHub Repository Importer: ")

    # ══════════════════════════════════════════════════════════════
    # SECTION 8: COMPLETE END-TO-END WORKFLOW STEP-BY-STEP
    # ══════════════════════════════════════════════════════════════
    add_custom_heading("8. Step-by-Step End-to-End Execution Walkthrough", level=1)
    add_body_p(
        "The following walkthrough details what happens under the hood when a developer initiates a request:"
    )
    
    flow_headers = ["Phase", "Initiator / Component", "Internal Action & Data Transformation"]
    flow_rows = [
        ["Phase 1: Ingestion", "User & GitHub Controller", "User imports a GitHub repo. Backend clones repo locally, chunks code files, and indexes embeddings in ChromaDB."],
        ["Phase 2: Prompt Dispatch", "User & Workspace Route", "User inputs prompt ('Add JWT refresh endpoint'). POST /api/workspace/run initializes LangGraph state with unique threadId."],
        ["Phase 3: Analysis & Planning", "Analyzer & Planner Nodes", "Analyzer identifies Express + Mongoose stack. Planner creates subtasks: model update, auth route, and controller logic."],
        ["Phase 4: Architecture Design", "Architect Node", "Architect defines schema modifications, route signatures (/api/auth/refresh), and controller function specs."],
        ["Phase 5: Implementation", "Developer Node", "Queries ChromaDB for existing auth logic, reads auth.controller.js via MCP, and generates exact patch snippets."],
        ["Phase 6: QA Verification", "Reviewer & Security & Tester", "Reviewer validates code syntax. Security checks token expiry security. Tester writes Jest test suite. Autonomous loops trigger if flaws are detected."],
        ["Phase 7: Documentation", "Documentation Agent", "Generates updated README and docs/api.md detailing the new endpoint parameters and responses."],
        ["Phase 8: Human Approval", "Approval Node & UI", "Graph pauses. Socket.IO notifies frontend. User reviews diff, risk score, and clicks 'Approve Changes'."],
        ["Phase 9: Disk Execution", "Execution Node", "Applies patches to disk using MCP edit_file and creates new test files. Updates vector store embeddings."],
        ["Phase 10: Git Publication", "GitHub Node", "Creates feature branch 'feature/jwt-refresh', commits changes, pushes to remote, and opens a GitHub Pull Request."]
    ]
    create_styled_table(flow_headers, flow_rows, [1.3, 1.8, 3.4])

    # ══════════════════════════════════════════════════════════════
    # SECTION 9: DATABASE SCHEMA & SECURITY CONTROLS
    # ══════════════════════════════════════════════════════════════
    add_custom_heading("9. Database Models & Enterprise Security Controls", level=1)
    add_body_p(
        "AutoDev AI implements comprehensive enterprise-grade security and authentication safeguards across its backend models:"
    )
    add_bullet("Stores user identity, hashed passwords (bcrypt), GitHub OAuth tokens, and profile data.", "User Model: ")
    add_bullet("Binds workspace projects to owner user IDs, ensuring complete data segregation.", "Project Model: ")
    add_bullet("Tracks cloned repository locations, GitHub remote URLs, default branches, and sync metadata.", "Repository Model: ")
    add_bullet("Persists audit trails of human approvals, risk assessments, modification feedback, and execution outcomes.", "Approval Model: ")
    add_bullet("Authentication utilizes short-lived JWT Access Tokens paired with HTTP-Only, SameSite Strict Refresh Cookies for robust protection against XSS and CSRF.", "JWT Security Architecture: ")

    # ══════════════════════════════════════════════════════════════
    # SECTION 10: SUMMARY & CONCLUSION
    # ══════════════════════════════════════════════════════════════
    add_custom_heading("10. Conclusion & Architectural Strengths", level=1)
    add_body_p(
        "AutoDev AI represents a state-of-the-art implementation of multi-agent software engineering. "
        "By fusing LangGraph's cyclic state orchestration, ChromaDB's semantic RAG retrieval, Anthropic's Model Context Protocol (MCP), "
        "and a human-in-the-loop approval workflow, AutoDev AI bridges the gap between raw AI generation and reliable, production-ready software development."
    )
    
    # Save file
    output_path = r"c:\Projects\Major Project\Documentation\AutoDev_AI_Complete_Architecture_Summary.docx"
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    doc.save(output_path)
    print(f"Document successfully created at: {output_path}")

if __name__ == "__main__":
    create_document()
