/**
 * Minimal Model Context Protocol (MCP) client for Streamable HTTP servers.
 * Works with FreeLLMAPI (/mcp) and any MCP server exposed over HTTP.
 */

export interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpServerConfig {
  id: string;
  name: string;
  url: string;
  token: string;
  enabled: boolean;
}

interface JsonRpcMessage {
  jsonrpc?: string;
  id?: number | string | null;
  method?: string;
  result?: unknown;
  error?: { code?: number; message?: string };
}

export class McpClient {
  private nextId = 1;
  private sessionId = '';
  private protocolVersion = '';
  private initialized = false;

  constructor(
    private url: string,
    private token = ''
  ) {}

  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (this.token.trim()) {
      headers.Authorization = /^Bearer\s/i.test(this.token)
        ? this.token
        : `Bearer ${this.token.trim()}`;
    }
    if (this.sessionId) headers['Mcp-Session-Id'] = this.sessionId;
    if (this.protocolVersion) headers['MCP-Protocol-Version'] = this.protocolVersion;
    return headers;
  }

  private parsePayload(text: string, expectedId: number | null): unknown {
    if (!text.trim()) return null;
    const messages: JsonRpcMessage[] = [];
    if (text.includes('data:')) {
      for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          messages.push(JSON.parse(payload) as JsonRpcMessage);
        } catch {
          /* ignore keep-alive / partial lines */
        }
      }
    } else {
      try {
        messages.push(JSON.parse(text) as JsonRpcMessage);
      } catch {
        throw new Error(`Invalid MCP response: ${text.slice(0, 200)}`);
      }
    }
    const match = expectedId === null ? messages[0] : messages.find((m) => m.id === expectedId);
    if (!match) return null;
    if (match.error) throw new Error(match.error.message || `MCP error ${match.error.code ?? ''}`);
    return match.result;
  }

  private async rpc(
    method: string,
    params?: unknown,
    notification = false
  ): Promise<unknown> {
    const id = notification ? null : this.nextId++;
    const body: Record<string, unknown> = { jsonrpc: '2.0', method };
    if (params !== undefined) body.params = params;
    if (id !== null) body.id = id;

    const resp = await fetch(this.url, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
    });
    const session = resp.headers.get('mcp-session-id');
    if (session) this.sessionId = session;
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw new Error(`MCP HTTP ${resp.status}: ${text.slice(0, 300)}`);
    }
    if (notification) return null;
    const text = await resp.text();
    return this.parsePayload(text, id);
  }

  async initialize(): Promise<unknown> {
    if (this.initialized) return null;
    const result = await this.rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'ARUU AI', version: '1.0' },
    });
    const negotiated = (result as { protocolVersion?: string } | null)?.protocolVersion;
    if (negotiated) this.protocolVersion = negotiated;
    try {
      await this.rpc('notifications/initialized', undefined, true);
    } catch {
      /* notification errors are non-fatal */
    }
    this.initialized = true;
    return result;
  }

  private toolsCache: McpTool[] = [];

  async listTools(): Promise<McpTool[]> {
    await this.initialize();
    const result = (await this.rpc('tools/list', {})) as { tools?: McpTool[] } | null;
    this.toolsCache = Array.isArray(result?.tools) ? result.tools : [];
    return this.toolsCache;
  }

  /** Example arguments auto-generated from a tool's inputSchema. */
  exampleArgs(name: string): Record<string, unknown> {
    const tool = this.toolsCache.find((t) => t.name === name);
    const schema = (tool?.inputSchema || {}) as {
      properties?: Record<
        string,
        { type?: string; description?: string; enum?: unknown[] }
      >;
      required?: string[];
    };
    const props = schema.properties || {};
    const required = schema.required || [];

    const sample = (key: string, p?: { type?: string; enum?: unknown[] }): unknown => {
      const lower = key.toLowerCase();
      if (Array.isArray(p?.enum) && p.enum.length > 0) return p.enum[0];
      if (/libraryid/.test(lower)) return '/facebook/react';
      if (/reponame|repository/.test(lower)) return 'facebook/react';
      if (/libraryname/.test(lower)) return 'React';
      if (/^library/.test(lower)) return 'react';
      if (/query|question/.test(lower)) return 'React hooks documentation';
      if (/^url/.test(lower)) return 'https://example.com';
      if (/path/.test(lower)) return '/storage/emulated/0/Download';
      if (/lang/.test(lower)) return 'JavaScript';
      if (/version/.test(lower)) return '15.4.3';
      if (p?.type === 'number' || p?.type === 'integer') return 1;
      if (p?.type === 'boolean') return true;
      if (p?.type === 'array') return [];
      return 'value';
    };

    const example: Record<string, unknown> = {};
    // Required fields FIRST — even if they are missing from `properties`.
    for (const key of required) example[key] = sample(key, props[key]);
    // Then remaining optional fields with known types.
    for (const key of Object.keys(props)) {
      if (key in example) continue;
      if (['version', 'language'].includes(key)) example[key] = sample(key, props[key]);
    }
    return example;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<string> {
    await this.initialize();
    const result = await this.rpc('tools/call', { name, arguments: args });
    const typed = result as
      | { content?: Array<{ type?: string; text?: string }>; isError?: boolean }
      | null;
    const text = (typed?.content || [])
      .map((part) => (part.type === 'text' || !part.type ? part.text || '' : `[${part.type}]`))
      .join('\n')
      .trim();
    if (typed?.isError) throw new Error(text || 'MCP tool returned an error');
    return text || JSON.stringify(result ?? null);
  }
}
