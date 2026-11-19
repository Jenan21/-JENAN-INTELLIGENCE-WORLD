#!/usr/bin/env node
/**
 * JENAN Intelligence World — local/private business services knowledge intake.
 * Examples:
 *   node scripts/stage-business-knowledge.mjs
 *   node scripts/stage-business-knowledge.mjs --apply --db=/secure/path/knowledge.sqlite
 *
 * Default is a read-only preview. --apply ONLY creates UNVERIFIED drafts;
 * it does not approve/publish/access customer data/execute agents or payments.
 */
import { resolve } from 'node:path';
import { openStore } from '../src/core.mjs';
import { planBusinessKnowledgeIntake, stageBusinessKnowledgeDrafts } from '../src/knowledge/business-service-intake.mjs';

function parseArgs(args) {
  const flags = new Set(args.filter(x => x.startsWith('--')));
  for (const arg of flags) {
    if (arg !== '--apply' && !arg.startsWith('--db=')) throw Error('Unexpected argument: ' + arg);
  }
  const dbArgs = args.filter(x => x.startsWith('--db='));
  if (dbArgs.length > 1) throw Error('Only one --db path is allowed');
  return {apply:flags.has('--apply'), dbFile:dbArgs[0]?.slice('--db='.length)};
}
function main() {
  const {apply, dbFile} = parseArgs(process.argv.slice(2));
  if (!apply) {
    const plan = planBusinessKnowledgeIntake();
    process.stdout.write(JSON.stringify({...plan, warning:'Dry run only; no DB opened or created'},null,2)+'\n');
    return;
  }
  if (!dbFile || dbFile === ':memory:' || !dbFile.trim()) {
    throw Error('For staging, supply an explicit private --db=/absolute/path.sqlite (not :memory:)');
  }
  const path=resolve(dbFile);
  const db=openStore(path);
  try {
    const result=stageBusinessKnowledgeDrafts(db,{id:'local-trusted-private-intake',role:'SUPER_ADMIN'});
    process.stdout.write(JSON.stringify({...result,database:path,
      warning:'Staged DRAFT versions only. Not published, integrated or deployed.'},null,2)+'\n');
  } finally {db.close();}
}
main();
