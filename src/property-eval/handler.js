/**
 * Dedicated property-eval Lambda.
 * Backend starts the run + persists; this worker does PDF prep + Claude.
 *
 * Event:
 * {
 *   propertyId, jobId, requestedBy, prompt, promptVersion, promptSource,
 *   formSnapshot, documents: [{url,fileName,section,role}],
 *   webhook: { url, headers }
 * }
 */
try {
  require('dotenv').config()
} catch {
  // Lambda uses console env vars
}

// Paths resolve from staged Lambda root (index.js next to modules/)
const {
  prepareDocumentsForAi,
} = require('./modules/aiEvaluation/helpers/prepareDocuments')
const {
  evaluatePropertyAgainstDocuments,
} = require('./modules/aiEvaluation/claudeAiEngine')

const postWebhook = async (webhook, body) => {
  if (!webhook?.url) throw new Error('Missing webhook.url')
  const response = await fetch(webhook.url, {
    method: webhook.method || 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(webhook.headers || {}),
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`Webhook failed: HTTP ${response.status} ${text}`.trim())
  }
}

const handler = async (event = {}) => {
  const propertyId = event.propertyId
  const jobId = event.jobId
  console.log('property-eval start', { propertyId, jobId })

  try {
    if (!propertyId) throw new Error('propertyId is required')
    if (!event.formSnapshot) throw new Error('formSnapshot is required')
    if (!Array.isArray(event.documents)) throw new Error('documents is required')

    const preparedDocs = await prepareDocumentsForAi(event.documents || [])
    const { model, findings, documentsReviewed } =
      await evaluatePropertyAgainstDocuments({
        formSnapshot: event.formSnapshot,
        documents: preparedDocs,
        prompt: event.prompt || null,
      })

    await postWebhook(event.webhook, {
      jobId,
      propertyId,
      status: 'success',
      model,
      findings,
      documentsReviewed,
      documentCount: (event.documents || []).length,
      prompt: event.prompt || null,
      promptVersion: event.promptVersion ?? null,
      promptSource: event.promptSource || null,
      requestedBy: event.requestedBy || null,
    })

    console.log('property-eval done', {
      propertyId,
      jobId,
      findings: findings.length,
    })
    return { ok: true, propertyId, jobId, findings: findings.length }
  } catch (err) {
    console.error('property-eval failed', propertyId, jobId, err)
    try {
      if (event.webhook?.url) {
        await postWebhook(event.webhook, {
          jobId,
          propertyId,
          status: 'failure',
          error: err.message || 'Property evaluation failed',
          requestedBy: event.requestedBy || null,
        })
      }
    } catch (webhookErr) {
      console.error('property-eval webhook failure report failed', webhookErr)
    }
    return {
      ok: false,
      propertyId,
      jobId,
      error: err.message || 'Property evaluation failed',
    }
  }
}

module.exports = { handler }
