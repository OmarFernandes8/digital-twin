import express, { Router } from 'express';
import { requirePermission } from '../auth/middleware';
import { getDataset, listDatasets, deleteDataset } from '../datasets/repository';
import { getDatasetPayload, invalidate } from '../datasets/analysis';
import { ImportError, ImportRequest, importCsv, previewCsv } from '../datasets/import';
import { audit } from '../audit';
import { liveAnalysis } from '../analysis/live';

export const datasetsRouter = Router();
const bigJson = express.json({ limit: '10mb' });

datasetsRouter.get('/datasets', requirePermission('site:view'), (req, res) => {
  res.json(listDatasets(typeof req.query.machineId === 'string' ? req.query.machineId : undefined));
});

/** Rows, per-row health and findings of one dataset. Read-only: playback never changes it. */
datasetsRouter.get('/datasets/:id', requirePermission('site:view'), (req, res) => {
  const payload = getDatasetPayload(String(req.params.id));
  if (!payload) {
    res.status(404).json({ error: 'Dataset not found' });
    return;
  }
  res.json(payload);
});

datasetsRouter.delete('/datasets/:id', requirePermission('data:import'), (req, res) => {
  const d = getDataset(String(req.params.id));
  if (!d) {
    res.status(404).json({ error: 'Dataset not found' });
    return;
  }
  if (d.origin !== 'import') {
    res.status(400).json({ error: 'Project datasets cannot be deleted from the website' });
    return;
  }
  deleteDataset(d.id);
  invalidate(d.id);
  audit(req.user, 'data.delete', { type: 'dataset', id: d.id }, `Deleted imported dataset ${d.name ?? d.id}`, { machineId: d.machineId });
  res.json({ deleted: d.id });
});

datasetsRouter.post('/imports/preview', bigJson, requirePermission('data:import'), (req, res) => {
  try {
    if (typeof req.body?.csv !== 'string') throw new ImportError('Send the file contents as "csv".');
    res.json(previewCsv(req.body.csv));
  } catch (e) {
    if (e instanceof ImportError) res.status(400).json({ error: e.message, details: e.details });
    else throw e;
  }
});

datasetsRouter.post('/imports', bigJson, requirePermission('data:import'), (req, res) => {
  const parsed = ImportRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'The import request is not valid.', details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
    return;
  }
  try {
    const out = importCsv(parsed.data, req.user!);
    audit(req.user, 'data.import', { type: 'dataset', id: out.datasetId }, `Imported ${out.rowsImported} rows of CSV data for ${parsed.data.machineId}`,
      { machineId: parsed.data.machineId, rowsRead: out.rowsRead, rowsImported: out.rowsImported });
    res.status(201).json(out);
  } catch (e) {
    if (e instanceof ImportError) res.status(400).json({ error: e.message, details: e.details });
    else throw e;
  }
});

datasetsRouter.get('/health/live', requirePermission('site:view'), (_req, res) => {
  res.json(liveAnalysis.all());
});

datasetsRouter.get('/anomalies/live', requirePermission('site:view'), (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 300);
  res.json(liveAnalysis.recentEvents(limit));
});
