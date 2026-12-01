'use strict';

const express = require('express');
const crypto = require('crypto');
const router = express.Router();

router.post('/completions', (req, res) => {
  const prompt = String(req.body?.prompt || 'Hello API Circle');
  const model = String(req.body?.model || 'circle-llm-1');

  return res.status(200).json({
    provider: 'mock-ai-api',
    id: `cmpl_${crypto.randomBytes(6).toString('hex')}`,
    model,
    choices: [
      {
        index: 0,
        text: `Simulated AI response for: "${prompt.slice(0, 80)}"`,
        finishReason: 'stop',
      },
    ],
    usage: {
      promptTokens: Math.max(4, Math.ceil(prompt.length / 4)),
      completionTokens: 12,
      totalTokens: Math.max(16, Math.ceil(prompt.length / 4) + 12),
    },
  });
});

router.post('/embeddings', (req, res) => {
  const input = String(req.body?.input || 'API Circle');
  const hash = crypto.createHash('sha256').update(input).digest();
  const vector = Array.from({ length: 8 }, (_, i) => Number(((hash[i] / 255) * 2 - 1).toFixed(4)));

  return res.status(200).json({
    provider: 'mock-ai-api',
    model: String(req.body?.model || 'circle-embed-v1'),
    dimensions: vector.length,
    embedding: vector,
  });
});

router.post('/sentiment', (req, res) => {
  const text = String(req.body?.text || '').toLowerCase();
  const positiveWords = ['great', 'fast', 'awesome', 'love', 'reliable', 'good'];
  const negativeWords = ['bad', 'slow', 'broken', 'error', 'fail', 'down'];

  let score = 0;
  for (const w of positiveWords) if (text.includes(w)) score += 0.25;
  for (const w of negativeWords) if (text.includes(w)) score -= 0.25;

  const label = score > 0.1 ? 'positive' : score < -0.1 ? 'negative' : 'neutral';
  return res.status(200).json({
    provider: 'mock-ai-api',
    sentiment: label,
    score: Number(Math.max(-1, Math.min(1, score)).toFixed(2)),
  });
});

module.exports = router;
