import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Server,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { useAruu } from '../context/AruuContext';
import { decryptApiKey, encryptApiKey, maskApiKey } from '../utils/crypto';
import { McpClient, type McpTool } from '../utils/mcpClient';
import {
  loadSkills,
  saveSkills,
  type AgentSkill,
  type SkillScope,
} from '../utils/skillsStore';

interface StoredMcpServer {
  id: string;
  name: string;
  url: string;
  tokenEnc: string;
  maskedToken: string;
  enabled: boolean;
}

const MCP_STORAGE = 'aruu_mcp_servers_v1';

const MCP_CATALOG: Array<{
  name: string;
  repo: string;
  command: string;
  note: string;
  hostedUrl?: string;
}> = [
  {
    name: 'DeepWiki (hosted)',
    repo: 'https://github.com/cognitionai/deepwiki',
    command: 'No setup needed',
    note: 'Public GitHub repos ke baare me Q&A aur wiki reading (no key).',
    hostedUrl: 'https://mcp.deepwiki.com/mcp',
  },
  {
    name: 'Context7 (hosted)',
    repo: 'https://github.com/upstash/context7',
    command: 'No setup needed',
    note: 'Libraries ki latest documentation lookup (no key, rate-limited).',
    hostedUrl: 'https://mcp.context7.com/mcp',
  },
  {
    name: 'GitMCP (hosted)',
    repo: 'https://github.com/idosal/gitMCP',
    command: 'https://gitmcp.io/{owner}/{repo}',
    note: 'Kisi bhi public GitHub repo ka docs MCP (URL me owner/repo dalo).',
  },
  {
    name: 'Filesystem',
    repo: 'https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem',
    command: 'npx -y @modelcontextprotocol/server-filesystem /storage/emulated/0/Download',
    note: 'Files padho/likho (sirf diya gaya folder).',
  },
  {
    name: 'Memory',
    repo: 'https://github.com/modelcontextprotocol/servers/tree/main/src/memory',
    command: 'npx -y @modelcontextprotocol/server-memory',
    note: 'Persistent memory / knowledge graph.',
  },
  {
    name: 'Sequential Thinking',
    repo: 'https://github.com/modelcontextprotocol/servers/tree/main/src/sequentialthinking',
    command: 'npx -y @modelcontextprotocol/server-sequential-thinking',
    note: 'Step-by-step planning aur reasoning.',
  },
  {
    name: 'Git',
    repo: 'https://github.com/modelcontextprotocol/servers/tree/main/src/git',
    command: 'npx -y @modelcontextprotocol/server-git --repository /storage/emulated/0/Download/project',
    note: 'Git repo ke tools.',
  },
  {
    name: 'Fetch',
    repo: 'https://github.com/modelcontextprotocol/servers/tree/main/src/fetch',
    command: 'uvx mcp-server-fetch',
    note: 'Web pages fetch karo.',
  },
  {
    name: 'Time',
    repo: 'https://github.com/modelcontextprotocol/servers/tree/main/src/time',
    command: 'uvx mcp-server-time',
    note: 'Time aur timezone conversions.',
  },
  {
    name: 'SQLite',
    repo: 'https://github.com/modelcontextprotocol/servers/tree/main/src/sqlite',
    command: 'uvx mcp-server-sqlite --db-path /storage/emulated/0/Download/aruu.db',
    note: 'Local SQLite database.',
  },
  {
    name: 'FreeLLMAPI',
    repo: 'https://github.com/tashfeenahmed/freellmapi',
    command: 'FreeLLMAPI chalao → http://localhost:3001/mcp (dashboard me MCP ON karo)',
    note: '87 free providers ka MCP router.',
  },
];

function loadServers(): StoredMcpServer[] {
  try {
    const raw = localStorage.getItem(MCP_STORAGE);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is StoredMcpServer =>
        Boolean(s) &&
        typeof s === 'object' &&
        typeof (s as StoredMcpServer).id === 'string' &&
        typeof (s as StoredMcpServer).url === 'string'
    );
  } catch {
    return [];
  }
}

function saveServers(servers: StoredMcpServer[]): void {
  try {
    localStorage.setItem(MCP_STORAGE, JSON.stringify(servers));
  } catch {
    /* ignore */
  }
}

async function fetchSkillsFromGitHub(
  input: string
): Promise<Array<{ name: string; content: string; sourceUrl: string }>> {
  const u = new URL(input.trim());
  const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

  if (u.hostname === 'raw.githubusercontent.com') {
    const resp = await fetch(u.toString());
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const content = await resp.text();
    const parts = u.pathname.split('/').filter(Boolean);
    const name = (parts[parts.length - 2] || 'GitHub Skill').replace(/[-_]/g, ' ');
    return [{ name, content, sourceUrl: u.toString() }];
  }
  if (u.hostname !== 'github.com') {
    throw new Error('Sirf github.com ya raw.githubusercontent.com URL support hai.');
  }
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts.length < 2) throw new Error('GitHub repo URL incomplete hai.');
  const owner = parts[0];
  const repo = parts[1];
  const kind = parts[2];
  const branch = kind === 'tree' || kind === 'blob' ? parts[3] || 'main' : 'main';
  const subPath = kind === 'tree' || kind === 'blob' ? parts.slice(4).join('/') : '';

  if (kind === 'blob') {
    const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${subPath}`;
    const resp = await fetch(rawUrl);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const content = await resp.text();
    const name = (subPath.split('/').slice(-2, -1)[0] || repo).replace(/[-_]/g, ' ');
    return [{ name, content, sourceUrl: rawUrl }];
  }

  let tree: { tree?: Array<{ path?: string; type?: string }> } | null = null;
  let usedBranch = branch;
  for (const candidate of [branch, 'main', 'master']) {
    const resp = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(candidate)}?recursive=1`,
      { headers: { Accept: 'application/vnd.github+json' } }
    );
    if (resp.ok) {
      tree = await resp.json();
      usedBranch = candidate;
      break;
    }
    if (resp.status !== 404) {
      throw new Error(`GitHub API HTTP ${resp.status} (rate limit ho sakti hai, thodi der baad try karo)`);
    }
  }
  if (!tree) throw new Error('GitHub repo/branch nahi mila.');
  const paths = (tree.tree || [])
    .filter((t) => t.type === 'blob' && /(^|\/)SKILL\.md$/i.test(String(t.path || '')))
    .map((t) => String(t.path));
  const scoped = subPath
    ? paths.filter((p) => p === subPath || p.startsWith(subPath.replace(/\/$/, '') + '/'))
    : paths;
  const limited = scoped.slice(0, 600);
  if (limited.length === 0) throw new Error('Is path me koi SKILL.md file nahi mili.');

  const out: Array<{ name: string; content: string; sourceUrl: string }> = [];
  for (const p of limited) {
    const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${usedBranch}/${p}`;
    const resp = await fetch(rawUrl);
    if (!resp.ok) continue;
    const content = await resp.text();
    if (!content.trim()) continue;
    const name = (p.split('/').slice(-2, -1)[0] || repo).replace(/[-_]/g, ' ');
    out.push({ name, content, sourceUrl: rawUrl });
    await sleep(60);
  }
  return out;
}

const CODING_SKILL_PRESETS: Array<{
  label: string;
  url: string;
  note: string;
}> = [
  {
    label: 'Anthropic Coding Skills',
    url: 'https://github.com/anthropics/skills/tree/main/skills',
    note: 'frontend-design, mcp-builder, pdf, docx, canvas-design, algorithmic-art + aur (20 skills).',
  },
  {
    label: 'NVIDIA Coding Skills',
    url: 'https://github.com/NVIDIA/skills/tree/main/plugins/nvidia-tao-toolkit/skills',
    note: 'TAO toolkit AI/data skills (GPU planning + commands ke liye).',
  },
  {
    label: 'GitHub Copilot Skills',
    url: 'https://github.com/github/awesome-copilot/tree/main/skills',
    note: 'Official community collection (497 skills me se pehle 12: code review, docs, testing aur coding workflows).',
  },
];

export const McpSkillsView: React.FC = () => {
  const { theme } = useAruu();
  const [servers, setServers] = useState<StoredMcpServer[]>(loadServers);
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('http://127.0.0.1:8000/mcp');
  const [newToken, setNewToken] = useState('');
  const [activeServerId, setActiveServerId] = useState('');
  const [tools, setTools] = useState<McpTool[]>([]);
  const [selectedTool, setSelectedTool] = useState('');
  const [toolArgs, setToolArgs] = useState('{}');
  const [toolResult, setToolResult] = useState('');
  const [mcpBusy, setMcpBusy] = useState(false);
  const [mcpMsg, setMcpMsg] = useState('');
  const mcpClientRef = React.useRef<McpClient | null>(null);

  const [skillScope, setSkillScope] = useState<SkillScope>('code');
  const [skills, setSkills] = useState<AgentSkill[]>(() => loadSkills('code'));
  const [skillName, setSkillName] = useState('');
  const [skillUrl, setSkillUrl] = useState('');
  const [skillContent, setSkillContent] = useState('');
  const [skillMsg, setSkillMsg] = useState('');
  const [skillBusy, setSkillBusy] = useState(false);

  useEffect(() => saveServers(servers), [servers]);
  useEffect(() => saveSkills(skills, skillScope), [skills, skillScope]);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setMcpMsg(`${label} copied.`);
    } catch {
      setMcpMsg(text);
    }
  };

  const connectServer = async (server: StoredMcpServer) => {
    setMcpBusy(true);
    setMcpMsg(`Connecting to ${server.name}...`);
    setTools([]);
    setToolResult('');
    try {
      const token = server.tokenEnc ? await decryptApiKey(server.tokenEnc) : '';
      const client = new McpClient(server.url, token);
      const list = await client.listTools();
      mcpClientRef.current = client;
      setActiveServerId(server.id);
      setTools(list);
      const first = list[0]?.name || '';
      setSelectedTool(first);
      if (first) setToolArgs(JSON.stringify(client.exampleArgs(first), null, 2));
      setToolResult('');
      setMcpMsg(`${server.name}: ${list.length} tool(s) connected.`);
    } catch (err) {
      setMcpMsg(
        `${err instanceof Error ? err.message : 'MCP connect failed'} · Termux me server aur supergateway chalu hai?`
      );
    } finally {
      setMcpBusy(false);
    }
  };

  const addServer = async () => {    const url = newUrl.trim();
    if (!url) return;
    let name = newName.trim();
    if (!name) {
      try {
        name = new URL(url).host;
      } catch {
        name = 'MCP Server';
      }
    }
    const tokenEnc = newToken.trim() ? await encryptApiKey(newToken) : '';
    const item: StoredMcpServer = {
      id: `mcp-${Date.now()}`,
      name,
      url,
      tokenEnc,
      maskedToken: newToken.trim() ? maskApiKey(newToken) : 'No token',
      enabled: true,
    };
    setServers((p) => [...p, item]);
    setNewName('');
    setNewToken('');
    await connectServer(item);
  };

  const addHostedServer = async (name: string, url: string) => {
    const existing = servers.find((s) => s.url === url);
    if (existing) {
      await connectServer(existing);
      return;
    }
    const item: StoredMcpServer = {
      id: `mcp-${Date.now()}`,
      name,
      url,
      tokenEnc: '',
      maskedToken: 'No token',
      enabled: true,
    };
    setServers((p) => [...p, item]);
    await connectServer(item);
  };

  const applyExampleArgs = (name: string) => {
    const example = mcpClientRef.current?.exampleArgs(name) || {};
    setToolArgs(JSON.stringify(example, null, 2));
    setToolResult('');
  };

  const callTool = async () => {
    const server = servers.find((s) => s.id === activeServerId);
    if (!server || !selectedTool) return;
    setMcpBusy(true);
    setToolResult('');
    try {
      const token = server.tokenEnc ? await decryptApiKey(server.tokenEnc) : '';
      const client = new McpClient(server.url, token);
      let args: Record<string, unknown> = {};
      try {
        args = toolArgs.trim() ? (JSON.parse(toolArgs) as Record<string, unknown>) : {};
      } catch {
        throw new Error('Arguments valid JSON nahi hain.');
      }
      const required = (
        tools.find((t) => t.name === selectedTool)?.inputSchema as
          | { required?: string[] }
          | undefined
      )?.required;
      if (Array.isArray(required)) {
        const missing = required.filter(
          (key) => args[key] === undefined || String(args[key]).trim() === ''
        );
        if (missing.length > 0) {
          throw new Error(
            `Required arguments missing: ${missing.join(', ')}. Tool select karte hi example auto-fill ho jata hai.`
          );
        }
      }
      const result = await client.callTool(selectedTool, args);
      setToolResult(result);
    } catch (err) {
      setToolResult(err instanceof Error ? err.message : 'Tool call failed');
    } finally {
      setMcpBusy(false);
    }
  };

  const switchScope = (scope: SkillScope) => {
    setSkillScope(scope);
    setSkills(loadSkills(scope));
    setSkillMsg('');
  };

  const addSkillManually = () => {
    const content = skillContent.trim();
    if (!content) {
      setSkillMsg('SKILL.md content ya GitHub URL dalo.');
      return;
    }
    setSkills((p) => [
      {
        id: `skill-${Date.now()}`,
        name: skillName.trim() || 'Custom Skill',
        content,
        enabled: true,
        scope: skillScope,
        createdAt: Date.now(),
      },
      ...p,
    ]);
    setSkillName('');
    setSkillContent('');
    setSkillMsg('Skill add ho gayi.');
  };

  const importFromGitHub = async () => {
    if (!skillUrl.trim()) {
      setSkillMsg('GitHub URL dalo.');
      return;
    }
    setSkillBusy(true);
    setSkillMsg('GitHub se SKILL.md files la raha hoon...');
    try {
      const imported = await fetchSkillsFromGitHub(skillUrl);
      if (imported.length === 0) throw new Error('Koi SKILL.md file nahi mili.');
      setSkills((p) => {
        const existing = new Set(p.map((s) => `${s.name}|${s.sourceUrl || ''}`));
        const fresh = imported
          .filter((s) => !existing.has(`${s.name}|${s.sourceUrl}`))
          .map((s, i) => ({
            id: `skill-${Date.now()}-${i}`,
            name: s.name,
            content: s.content,
            sourceUrl: s.sourceUrl,
            enabled: true,
            scope: skillScope,
            createdAt: Date.now(),
          }));
        return [...fresh, ...p];
      });
      setSkillMsg(`${imported.length} skill(s) import ho gayi. Code Agent me use hongi.`);
      setSkillUrl('');
    } catch (err) {
      setSkillMsg(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setSkillBusy(false);
    }
  };

  const enabledSkills = skills.filter((s) => s.enabled).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* MCP servers */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-cyan-500" />
          <h2 className="text-lg font-bold">MCP Servers</h2>
        </div>
        <p className="text-xs text-slate-500">
          Hosted servers (DeepWiki, Context7) bina setup ke hain — Add &amp; Connect dabao. Local
          stdio servers ke liye Termux me server chalao, phir yahan URL add karke connect karo.
        </p>

        <div className="p-3 rounded-xl bg-slate-100 dark:bg-white/5 text-[11px] font-mono break-all">
          npx -y supergateway --stdio &quot;&lt;server command&gt;&quot; --port 8000
          <br />
          → http://127.0.0.1:8000/mcp
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {MCP_CATALOG.map((item) => (
            <div
              key={item.name}
              className="p-2.5 rounded-xl border border-slate-200 dark:border-white/10 space-y-1"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold">{item.name}</span>
                <a
                  href={item.repo}
                  target="_blank"
                  rel="noreferrer"
                  className="text-slate-400 hover:text-pink-500"
                  aria-label={`${item.name} GitHub`}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
              <div className="text-[10px] text-slate-500">{item.note}</div>
              {item.hostedUrl ? (
                <div className="space-y-1">
                  <code className="block truncate text-[10px] font-mono text-emerald-600 dark:text-emerald-300">
                    {item.hostedUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => void addHostedServer(item.name, item.hostedUrl!)}
                    className="w-full px-2 py-1 rounded-lg text-[10px] font-semibold text-white"
                    style={{ backgroundColor: theme.accentColor }}
                  >
                    Add &amp; Connect (no Termux)
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1">
                  <code className="flex-1 min-w-0 truncate text-[10px] font-mono text-slate-600 dark:text-slate-300">
                    {item.command}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyText(item.command, `${item.name} command`)}
                    className="p-1 rounded border border-slate-200 dark:border-white/10"
                    aria-label="Copy command"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
          <div className="text-xs font-bold">Add MCP Server</div>
          <div className="flex gap-1.5">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Name (optional)"
              className="w-28 px-2.5 py-1.5 rounded-lg text-[11px] bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
            />
            <input
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="http://127.0.0.1:8000/mcp"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-[11px] font-mono bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
            />
          </div>
          <div className="flex gap-1.5">
            <input
              type="password"
              value={newToken}
              onChange={(e) => setNewToken(e.target.value)}
              placeholder="Token (optional, encrypted)"
              className="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
            />
            <button
              type="button"
              onClick={() => void addServer()}
              disabled={mcpBusy || !newUrl.trim()}
              className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: theme.accentColor }}
            >
              Add &amp; Connect
            </button>
          </div>
        </div>

        {mcpMsg && <div className="text-[11px] text-slate-500 break-words">{mcpMsg}</div>}

        <div className="space-y-1.5">
          {servers.map((server) => (
            <div
              key={server.id}
              className={`p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                activeServerId === server.id
                  ? 'border-cyan-500/50 bg-cyan-500/5'
                  : 'border-slate-200 dark:border-white/10'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{server.name}</div>
                <div className="text-[10px] font-mono text-slate-500 truncate">
                  {server.url} · {server.maskedToken}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void connectServer(server)}
                  disabled={mcpBusy}
                  className="px-2 py-1 rounded-lg text-[10px] font-medium border border-slate-200 dark:border-white/10"
                >
                  Connect
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setServers((p) => p.filter((s) => s.id !== server.id));
                    if (activeServerId === server.id) setTools([]);
                  }}
                  className="p-1 text-red-500"
                  aria-label="Remove server"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {tools.length > 0 && (
          <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
            <div className="text-xs font-bold">Tools ({tools.length})</div>
            <select
              value={selectedTool}
              onChange={(e) => {
                setSelectedTool(e.target.value);
                applyExampleArgs(e.target.value);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-mono bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
            >
              {tools.map((t) => (
                <option key={t.name} value={t.name} className="bg-white dark:bg-slate-900">
                  {t.name}
                </option>
              ))}
            </select>

            {(() => {
              const tool = tools.find((t) => t.name === selectedTool);
              const req = (tool?.inputSchema as { required?: string[] } | undefined)?.required || [];
              return req.length > 0 ? (
                <div className="text-[10px] text-amber-600 dark:text-amber-300 font-mono">
                  required: {req.join(', ')}
                </div>
              ) : null;
            })()}

            {(() => {
              const desc = tools.find((t) => t.name === selectedTool)?.description;
              if (!desc) return null;
              return (
                <details className="text-[11px] text-slate-500">
                  <summary className="cursor-pointer truncate">Tool description (tap to read)</summary>
                  <p className="mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap">{desc}</p>
                </details>
              );
            })()}

            <div className="flex items-center gap-1.5">
              <textarea
                rows={3}
                value={toolArgs}
                onChange={(e) => setToolArgs(e.target.value)}
                placeholder='Arguments JSON'
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-[11px] font-mono bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              />
              <button
                type="button"
                onClick={() => applyExampleArgs(selectedTool)}
                className="shrink-0 px-2 py-1.5 rounded-lg text-[10px] font-medium border border-slate-200 dark:border-white/10"
              >
                Auto-fill
              </button>
            </div>
            <button
              type="button"
              onClick={() => void callTool()}
              disabled={mcpBusy || !selectedTool}
              className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white disabled:opacity-50 inline-flex items-center gap-1"
              style={{ backgroundColor: theme.primaryColor }}
            >
              {mcpBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
              Call Tool
            </button>
            {toolResult && (
              <pre className="max-h-44 overflow-auto whitespace-pre-wrap text-[11px] p-2 rounded-lg bg-slate-950 text-emerald-200">
                {toolResult}
              </pre>
            )}
          </div>
        )}
      </div>

      {/* Skills */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-pink-500" />
            <h2 className="text-lg font-bold">Agent Skills</h2>
          </div>
          <div className="flex items-center gap-1.5">
            {(['code', 'chat'] as SkillScope[]).map((scope) => (
              <button
                key={scope}
                type="button"
                onClick={() => switchScope(scope)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                  skillScope === scope
                    ? 'border-pink-500 bg-pink-500/15 text-pink-500'
                    : 'border-slate-200 dark:border-white/10'
                }`}
              >
                {scope === 'code' ? 'Auto Developer Skills' : 'AI Chat Skills'}
              </button>
            ))}
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-pink-500/15 text-pink-500 font-semibold">
              {enabledSkills} enabled
            </span>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          GitHub se SKILL.md import karo (NVIDIA, Anthropic, GitHub, koi bhi repo). Auto Developer
          Skills coding/Code Agent me, AI Chat Skills assistant me — alag-alag kaam karti hain.
        </p>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-500">Quick GitHub presets</div>
          <div className="grid grid-cols-1 gap-1.5">
            {CODING_SKILL_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={skillBusy}
                onClick={() => {
                  setSkillUrl(preset.url);
                  void (async () => {
                    setSkillBusy(true);
                    setSkillMsg(`${preset.label} import ho raha hai...`);
                    try {
                      const imported = await fetchSkillsFromGitHub(preset.url);
                      if (imported.length === 0) throw new Error('Koi SKILL.md nahi mili.');
                      setSkills((p) => {
                        const existing = new Set(p.map((s) => `${s.name}|${s.sourceUrl || ''}`));
                        const fresh = imported
                          .filter((s) => !existing.has(`${s.name}|${s.sourceUrl}`))
                          .map((s, i) => ({
                            id: `skill-${Date.now()}-${i}`,
                            name: s.name,
                            content: s.content,
                            sourceUrl: s.sourceUrl,
                            enabled: true,
                            scope: skillScope,
                            createdAt: Date.now(),
                          }));
                        return [...fresh, ...p];
                      });
                      setSkillMsg(`${preset.label}: ${imported.length} skill(s) import ho gayi.`);
                    } catch (err) {
                      setSkillMsg(err instanceof Error ? err.message : 'Import failed');
                    } finally {
                      setSkillBusy(false);
                    }
                  })();
                }}
                className="w-full p-2.5 rounded-xl border border-pink-500/30 bg-pink-500/5 text-left space-y-0.5 disabled:opacity-50"
              >
                <div className="text-xs font-bold text-pink-600 dark:text-pink-300">
                  {preset.label}
                </div>
                <div className="text-[10px] text-slate-500">{preset.note}</div>
                <div className="text-[10px] font-mono text-slate-400 truncate">{preset.url}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-1.5">
          <div className="text-xs font-bold">Import from GitHub</div>
          <div className="flex gap-1.5">
            <input
              value={skillUrl}
              onChange={(e) => setSkillUrl(e.target.value)}
              placeholder="https://github.com/NVIDIA/skills/tree/main/plugins/..."
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-[11px] bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
            />
            <button
              type="button"
              onClick={() => void importFromGitHub()}
              disabled={skillBusy}
              className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white disabled:opacity-50 inline-flex items-center gap-1"
              style={{ backgroundColor: theme.primaryColor }}
            >
              {skillBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Import
            </button>
          </div>
          <div className="text-[10px] text-slate-500">
            GitHub tree URL do → us folder ki saari SKILL.md files import ho jayengi (600 tak).
            Public repo hone chahiye.
          </div>
        </div>

        <details className="rounded-xl border border-slate-200 dark:border-white/10 p-2.5">
          <summary className="text-xs font-bold cursor-pointer">Manual SKILL.md add</summary>
          <div className="pt-2 space-y-1.5">
            <input
              value={skillName}
              onChange={(e) => setSkillName(e.target.value)}
              placeholder="Skill name"
              className="w-full px-2.5 py-1.5 rounded-lg text-[11px] bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
            />
            <textarea
              rows={4}
              value={skillContent}
              onChange={(e) => setSkillContent(e.target.value)}
              placeholder="SKILL.md content paste karo..."
              className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-mono bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
            />
            <button
              type="button"
              onClick={addSkillManually}
              className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white"
              style={{ backgroundColor: theme.accentColor }}
            >
              Add Skill
            </button>
          </div>
        </details>

        {skillMsg && <div className="text-[11px] text-slate-500 break-words">{skillMsg}</div>}

        <div className="space-y-1.5">
          {skills.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Koi skill nahi. GitHub URL se import karo ya manual add karo.
            </div>
          ) : (
            skills.map((skill) => (
              <div
                key={skill.id}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-white/10 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skill.enabled}
                      onChange={(e) =>
                        setSkills((p) =>
                          p.map((s) =>
                            s.id === skill.id ? { ...s, enabled: e.target.checked } : s
                          )
                        )
                      }
                      className="accent-pink-500"
                    />
                    <span className="text-xs font-semibold truncate">{skill.name}</span>
                    {skill.enabled && <CheckCircle2 className="w-3 h-3 text-emerald-500" />}
                  </label>
                  <div className="flex items-center gap-1 shrink-0">
                    {skill.sourceUrl && (
                      <a
                        href={skill.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-slate-400 hover:text-pink-500"
                        aria-label="Skill source"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setSkills((p) => p.filter((s) => s.id !== skill.id))}
                      className="text-red-500"
                      aria-label="Delete skill"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <details>
                  <summary className="text-[10px] text-slate-500 cursor-pointer">
                    {skill.content.length} chars · preview
                  </summary>
                  <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap text-[10px] text-slate-600 dark:text-slate-300">
                    {skill.content.slice(0, 1200)}
                  </pre>
                </details>
              </div>
            ))
          )}
        </div>

        <div className="text-[10px] text-slate-500">
          Tip: NVIDIA TAO skills sirf planning/commands ke liye useful hain (training ke liye NVIDIA
          GPU chahiye). Enabled skills Code Agent ke saath use hoti hain.
        </div>
      </div>
    </div>
  );
};
