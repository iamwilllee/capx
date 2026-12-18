import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import net from 'node:net';
import {
  parsePreset,
  inserts,
  hideKeys,
  webHide,
  shortcuts,
  webRegions,
  widgets,
  views,
  sources,
  orders,
  regions,
  fonts,
  limits,
} from '../../packages/recipe-core/src/preset.ts';
import { privateDirectory, receive, send, socketPath } from './transport.mjs';

const server = new McpServer({ name: 'capx', version: '0.1.0' });
const offline = '未连接。在 Chrome 打开 HTTPS 页面，启用本站，在「设置」中点击「连接我的 Agent」。';
let socket;
let inflight;
function invoke(tool, preset) {
  if (inflight) throw Error('请等待上一条操作完成');
  privateDirectory();
  let timer;
  return new Promise((resolve, reject) => {
    if (!socket) {
      const conn = net.connect(socketPath);
      socket = conn;
      receive(conn, (msg) => {
        if (conn !== socket) return;
        const call = inflight;
        inflight = null;
        if (msg.error) call?.reject(Error(msg.error));
        else call?.resolve(msg.result);
      });
      conn.on('error', () => conn.destroy());
      conn.once('close', () => {
        if (socket !== conn) return;
        socket = null;
        inflight?.reject(Error(offline));
        inflight = null;
      });
    }
    inflight = { resolve, reject };
    timer = setTimeout(() => socket?.destroy(), 8000);
    try {
      send(socket, { tool, preset });
    } catch (e) {
      inflight = null;
      reject(e);
    }
  }).finally(() => clearTimeout(timer));
}

const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .optional();
const size = ([min, max]) => z.int().min(min).max(max).optional();
const style = z.strictObject({
  columns: size(limits.columns),
  gap: size(limits.gap),
  marginBlock: size(limits.marginBlock),
  maxWidth: size(limits.maxWidth),
  radius: size(limits.radius),
  padding: size(limits.padding),
  fontSize: size(limits.fontSize),
  lineHeight: size(limits.lineHeight),
  background: color,
  color,
  border: color,
  font: z.enum(fonts).optional(),
  shadow: z.boolean().optional(),
});
const preset = z.strictObject({
  schema: z.literal(3),
  reading: z.boolean().optional(),
  timeline: z.enum(['following', 'for-you']).optional(),
  elements: z
    .array(
      z.strictObject({
        target: z
          .string()
          .min(1)
          .max(640)
          .describe('A semantic region or inspect_page.element.target copied exactly from a user click'),
        style: style.optional(),
        insert: z
          .strictObject({
            type: z.enum(inserts),
            position: z.enum(['before', 'after']),
            title: z.string().min(1).max(32).optional(),
          })
          .optional(),
      }),
    )
    .max(12)
    .optional(),
  styles: z.partialRecord(z.enum([...regions, ...webRegions]), style).optional(),
  base: z.enum(['x', 'web']),
  hosts: z.array(z.string().max(253)).length(1),
  id: z.string().regex(/^[a-z][a-z0-9-]{1,47}$/),
  name: z.string().min(1).max(64),
  version: z.string().regex(/^\d{1,6}\.\d{1,6}\.\d{1,6}$/),
  author: z.string().max(64).optional(),
  hide: z.array(z.enum([...hideKeys, ...webHide])).max(hideKeys.length),
  layout: z.strictObject({ feedWidth: z.int().min(480).max(1200) }),
  theme: z.strictObject({
    bg: color,
    surface: color,
    text: color,
    muted: color,
    border: color,
    accent: color,
  }),
  widgets: z
    .array(
      z.union([
        z.strictObject({ type: z.literal('pulse'), position: z.literal('right'),
          context: z.boolean().optional(), project: z.boolean().optional(),
          actions: z.array(z.enum(shortcuts)).max(shortcuts.length).optional() }),
        z.strictObject({ type: z.enum(widgets), position: z.enum(['left', 'right', 'sidebar']) }),
        z.strictObject({
          type: z.enum(views),
          position: z.enum(['left', 'right', 'sidebar']),
          source: z.enum(sources),
          title: z.string().min(1).max(24),
          limit: z.int().min(1).max(12),
          sort: z.enum(orders),
          search: z.boolean().optional(),
        }),
      ]),
    )
    .max(6),
});
const tools = {
  capture_preview:
    'Request a user-reviewed thumbnail of the connected tab. Ask user first. Call again after approval for a single image, valid for 60 seconds. Never poll.',
  inspect_page:
    'Read safe page region names, bounds, computed design tokens, overflow and user-selected structural element path. No text.',
  get_site: 'Return the connected Capx site and session status. Does not enumerate tabs.',
  inspect_layout:
    'Read viewport, feed and sidebar geometry of the connected page. No page text or account data.',
  list_widgets: 'List web region capabilities, X widgets, positions and hide options. Works offline.',
  get_preset: 'Read active, preview and latest local draft for the connected host. Use draft only when asked to resume. No personal lists, links or notes.',
  validate_preset: 'Validate a complete Capx Recipe v3 preset offline.',
  preview_preset:
    'Temporarily preview a complete v3 preset on the connected tab. On success replaces this host’s local draft. Does not activate it.',
  undo_preview: 'Discard the current preview and any pending save request. Does not uninstall presets.',
  save_preset:
    'Request user confirmation in the Capx popup or Pulse side panel for the current preview. Pending does not mean installed.',
  export_preset:
    'Return the current preview or installed v3 preset as portable JSON. No filesystem writes.',
};
for (const [name, description] of Object.entries(tools)) {
  const inputSchema = ['validate_preset', 'preview_preset'].includes(name) ? { preset } : {};
  server.registerTool(
    name,
    {
      description,
      inputSchema,
      annotations: {
        readOnlyHint: !['capture_preview', 'preview_preset', 'undo_preview', 'save_preset'].includes(name),
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const value = args.preset ? parsePreset(args.preset) : undefined;
        const result =
          name === 'list_widgets'
            ? {
                elements: {
                  schema: 3,
                  limit: 12,
                  targets: 'region name or inspect_page.element.target',
                  inserts,
                  positions: ['before', 'after'],
                },
                web: {
                  schema: 3,
                  base: 'web',
                  hosts: 'exact connected hostname other than x.com',
                  hide: webHide,
                  regions: webRegions,
                  widgets: [],
                  pulse: { type:'pulse', position:'right', context:'optional boolean', project:'optional boolean', actions: shortcuts, max:1 },
                  feedWidth: 'max-width in px for main content',
                },
                base: 'x',
                reading: 'Optional boolean. Repost toggle and local reading mark on X home.',
                timeline: 'With reading enabled, select following (default) or for-you on entering Home.',
                hosts: ['x.com'],
                widgets,
                pulse: { type: 'pulse', position: 'right', max: 1, notes: 'Local Codex chat on X home and standard HTTPS pages. Optional context and project booleans, actions from analyze, summary, translate, study. Reserve the right position for Pulse alone. Preview shows a placeholder. Users connect manually. No task data in the recipe.' },
                panels: {
                  schema: 3,
                  views,
                  sources,
                  orders,
                  limit: [1, 12],
                  maxWidgets: 6,
                  notes:
                    'followers sort requires creators. creators requires a manually imported local roster and is private only. inspiration and rediscover use local bookmarks and visible X posts. X can read displayed data. collection is a local JSON import. Never include rows or URLs in presets.',
                },
                positions: ['left', 'right', 'sidebar'],
                hide: hideKeys,
                styles: { regions, fonts, limits, colors: ['background', 'color', 'border'], shadow: true },
              }
            : name === 'validate_preset'
              ? { valid: true, id: value.id }
              : await invoke(name, value);
        if (name === 'capture_preview' && result.jpeg)
          return { content: [{ type: 'image', data: result.jpeg, mimeType: 'image/jpeg' }] };
        return { content: [{ type: 'text', text: JSON.stringify(result) }] };
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: error.message }] };
      }
    },
  );
}
await server.connect(new StdioServerTransport());
process.stdin.on('end', () => socket?.destroy());
