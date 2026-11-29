import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { prepare } from '../database';
import { authenticateToken } from '../middleware/auth';
import { validateWebhookUrl } from '../services/webhook-validator';
import { dispatchSecureWebhook } from '../services/webhook-client';
import { enqueueWebhook } from '../services/webhook-queue';

const router = Router();
router.use(authenticateToken);

// 1. List automation rules
router.get('/rules', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const rules = await prepare(`
    SELECT * FROM automation_rules
    WHERE userId = $1
    ORDER BY createdAt DESC
  `).all(userId);
  res.json(rules);
});

// Create automation rule
router.post('/rules', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { name, description = '', triggerType, triggerConfig = {}, conditions = [], actions = [], enabled = true } = req.body;

  if (!name?.trim() || !triggerType) {
    return res.status(400).json({ error: 'Name and triggerType are required' });
  }

  // Phase 1 URL & IP validation for webhook actions
  if (Array.isArray(actions)) {
    for (const action of actions) {
      if (action.type === 'webhook' || action.type === 'http_post') {
        const url = action.config?.webhookUrl || action.config?.url || action.targetUrl || action.url;
        if (url) {
          const val = validateWebhookUrl(url);
          if (!val.valid) {
            return res.status(400).json({ error: `Webhook URL rejected: ${val.error}` });
          }
        }
      }
    }
  }

  const id = uuidv4();
  const rule = await prepare(`
    INSERT INTO automation_rules (id, userId, name, description, triggerType, triggerConfig, conditions, actions, enabled)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    RETURNING *
  `).get(
    id,
    userId,
    name.trim(),
    description,
    triggerType,
    JSON.stringify(triggerConfig),
    JSON.stringify(conditions),
    JSON.stringify(actions),
    enabled
  );

  res.status(201).json(rule);
});

// Update automation rule
router.put('/rules/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;
  const { name, description, triggerType, triggerConfig, conditions, actions, enabled } = req.body;

  // Phase 1 URL & IP validation for webhook actions
  if (Array.isArray(actions)) {
    for (const action of actions) {
      if (action.type === 'webhook' || action.type === 'http_post') {
        const url = action.config?.webhookUrl || action.config?.url || action.targetUrl || action.url;
        if (url) {
          const val = validateWebhookUrl(url);
          if (!val.valid) {
            return res.status(400).json({ error: `Webhook URL rejected: ${val.error}` });
          }
        }
      }
    }
  }

  const updated = await prepare(`
    UPDATE automation_rules
    SET name = COALESCE($1, name),
        description = COALESCE($2, description),
        triggerType = COALESCE($3, triggerType),
        triggerConfig = COALESCE($4, triggerConfig),
        conditions = COALESCE($5, conditions),
        actions = COALESCE($6, actions),
        enabled = COALESCE($7, enabled),
        updatedAt = NOW()
    WHERE id = $8 AND userId = $9
    RETURNING *
  `).get(
    name?.trim() || null,
    description !== undefined ? description : null,
    triggerType || null,
    triggerConfig !== undefined ? JSON.stringify(triggerConfig) : null,
    conditions !== undefined ? JSON.stringify(conditions) : null,
    actions !== undefined ? JSON.stringify(actions) : null,
    enabled !== undefined ? enabled : null,
    id,
    userId
  );

  if (!updated) return res.status(404).json({ error: 'Rule not found' });
  res.json(updated);
});

// Delete automation rule
router.delete('/rules/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  const rule = await prepare('SELECT id FROM automation_rules WHERE id = $1 AND userId = $2').get(id, userId);
  if (!rule) return res.status(404).json({ error: 'Rule not found' });
  await prepare('DELETE FROM automation_logs WHERE ruleId = $1').run(id);
  await prepare('DELETE FROM automation_rules WHERE id = $1 AND userId = $2').run(id, userId);
  res.json({ success: true });
});

// Manual Test Trigger
router.post('/rules/:id/test', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  const rule = await prepare('SELECT * FROM automation_rules WHERE id = $1 AND userId = $2').get(id, userId) as any;
  if (!rule) return res.status(404).json({ error: 'Rule not found' });

  const actions = Array.isArray(rule.actions) ? rule.actions : (typeof rule.actions === 'string' ? JSON.parse(rule.actions || '[]') : []);
  const actionResults: any[] = [];
  let overallStatus = 'success';

  for (const action of actions) {
    if (action.type === 'webhook' || action.type === 'http_post') {
      const url = action.config?.webhookUrl || action.config?.url || action.targetUrl || action.url;
      if (url) {
        const result = await dispatchSecureWebhook({
          url,
          payload: {
            event: 'test_trigger',
            ruleName: rule.name,
            timestamp: new Date().toISOString(),
            test: true,
          },
        });
        actionResults.push({ action: 'webhook', url, ...result });
        if (!result.success) overallStatus = 'failed';
      }
    } else {
      actionResults.push({ action: action.type, executed: true });
    }
  }

  const logId = uuidv4();
  const log = await prepare(`
    INSERT INTO automation_logs (id, ruleId, userId, status, details)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING *
  `).get(
    logId,
    id,
    userId,
    overallStatus,
    JSON.stringify({
      message: 'Manual test executed',
      trigger: rule.triggerType,
      actionsCount: actions.length,
      actionResults,
    })
  );

  await prepare('UPDATE automation_rules SET lastRunAt = NOW(), runCount = runCount + 1 WHERE id = $1').run(id);

  res.json({ success: overallStatus === 'success', log });
});

// 2. Logs
router.get('/logs', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { ruleId, limit = '50' } = req.query;

  let sql = `
    SELECT l.*, r.name as ruleName, r.triggerType
    FROM automation_logs l
    LEFT JOIN automation_rules r ON l.ruleId = r.id
    WHERE l.userId = $1
  `;
  const params: any[] = [userId];

  if (ruleId) {
    sql += ' AND l.ruleId = $2';
    params.push(ruleId);
  }
  sql += ' ORDER BY l.executedAt DESC LIMIT ' + Math.min(100, Math.max(1, parseInt(limit as string, 10) || 50));

  const logs = await prepare(sql).all(...params);
  res.json(logs);
});

// 3. Central Execution Engine for Background Triggers & Webhooks
export async function triggerAutomations(userId: string, triggerType: string, eventContext: any) {
  try {
    const rules = await prepare(`
      SELECT * FROM automation_rules
      WHERE userId = $1 AND enabled = true
        AND (triggerType = $2 OR triggerType = 'all' OR triggerType = '*')
    `).all(userId, triggerType) as any[];

    if (!rules || rules.length === 0) return;

    for (const rule of rules) {
      let conditionsMet = true;
      const conditions = Array.isArray(rule.conditions) ? rule.conditions : (typeof rule.conditions === 'string' ? JSON.parse(rule.conditions || '[]') : []);
      const actions = Array.isArray(rule.actions) ? rule.actions : (typeof rule.actions === 'string' ? JSON.parse(rule.actions || '[]') : []);

      // Check conditions
      for (const cond of conditions) {
        if (cond.field === 'name' && cond.operator === 'contains' && eventContext.file?.name) {
          if (!eventContext.file.name.toLowerCase().includes(String(cond.value).toLowerCase())) {
            conditionsMet = false;
            break;
          }
        }
        if (cond.field === 'extension' && eventContext.file?.name) {
          const ext = eventContext.file.name.split('.').pop()?.toLowerCase();
          if (ext !== String(cond.value).toLowerCase().replace(/^\./, '')) {
            conditionsMet = false;
            break;
          }
        }
      }

      if (!conditionsMet) continue;

      const actionResults: any[] = [];
      let overallStatus = 'success';

      for (const action of actions) {
        try {
          if (action.type === 'webhook' || action.type === 'http_post') {
            const url = action.config?.webhookUrl || action.config?.url || action.targetUrl || action.url;
            if (url) {
              await enqueueWebhook({
                userId,
                ruleId: rule.id,
                ruleName: rule.name,
                event: triggerType,
                url,
                payload: {
                  event: triggerType,
                  ruleName: rule.name,
                  timestamp: new Date().toISOString(),
                  context: eventContext,
                },
              });
              actionResults.push({ action: 'webhook', url, status: 'enqueued_in_hardened_queue' });
            }
          } else if (action.type === 'ocr_extract' || action.type === 'ocr') {
            actionResults.push({ action: 'ocr', message: 'Queued for text extraction & indexing', fileId: eventContext.file?.id });
          } else if (action.type === 'push_notify' || action.type === 'notification') {
            actionResults.push({ action: 'notification', message: `Automation dispatched for ${rule.name}` });
          } else {
            actionResults.push({ action: action.type, executed: true });
          }
        } catch (actErr: any) {
          overallStatus = 'partial_error';
          actionResults.push({ action: action.type, error: actErr.message });
        }
      }

      // Record in automation_logs
      const logId = uuidv4();
      await prepare(`
        INSERT INTO automation_logs (id, ruleId, userId, status, details)
        VALUES ($1, $2, $3, $4, $5)
      `).run(logId, rule.id, userId, overallStatus, JSON.stringify({ triggerType, actionResults, contextSummary: eventContext.file?.name || eventContext.file?.originalName || 'event' }));

      // Increment run count and update timestamp
      await prepare(`
        UPDATE automation_rules
        SET lastRunAt = NOW(), runCount = runCount + 1
        WHERE id = $1
      `).run(rule.id);
    }
  } catch (err) {
    console.error('[NexusFlow Engine Error]', err);
  }
}

export default router;
