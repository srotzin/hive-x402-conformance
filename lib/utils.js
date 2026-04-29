// lib/utils.js — shared helpers
import { createHash } from 'crypto';

export function isAddress(addr) {
  if (typeof addr !== 'string') return false;
  return /^0x[0-9a-fA-F]{40}$/.test(addr) || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
}

export function generateRunId() {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `run_${ts}_${rand}`;
}

export function sha256seal(obj) {
  return createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}
